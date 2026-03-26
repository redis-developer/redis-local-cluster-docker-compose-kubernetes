import { createCluster } from 'redis'
import BOOKS from './books.js'

// The prefix and index name.
const BOOK_PREFIX = 'book:'
const BOOK_INDEX = `${BOOK_PREFIX}index`

// Check that we have at least one root node. If we don't, we can't connect
// to the cluster.

if (!process.env.REDIS_ROOT_NODE_1) {
  console.error('Redis root node environment variables are not set.')
  console.error('Use: npm run start:docker')
  console.error(' or: npm run start:k8s')
  process.exit(1)
}

// Read REDIS_ROOT_NODE_n and REDIS_NODE_MAP_n from the environment.
// The root nodes are the localhost addresses the app connects to.
// The node map translates internal cluster hostnames back to those addresses.

const rootNodes = []
let nodeAddressMap

for (let i = 1; process.env[`REDIS_ROOT_NODE_${i}`]; i++) {
  const [rootHost, rootPort] = process.env[`REDIS_ROOT_NODE_${i}`].split(':')
  rootNodes.push({ socket: { host: rootHost, port: Number(rootPort) } })

  const mapEntry = process.env[`REDIS_NODE_MAP_${i}`]
  if (mapEntry) {
    nodeAddressMap ??= {}
    nodeAddressMap[mapEntry] = { host: rootHost, port: Number(rootPort) }
  }
}

// Connect to the cluster.
console.log('Connecting to Redis cluster...')
const redisClient = await createCluster({ rootNodes, nodeAddressMap }).connect()

// Flush all data and drop the index. FLUSHALL removes keys but not index
// definitions, so we need to drop the index explicitly.
console.log('Flushing all data...')
const indices = await redisClient.ft._list()
if (indices.includes(BOOK_INDEX)) await redisClient.ft.dropIndex(BOOK_INDEX)
await redisClient.flushAll()

// Create the index.
console.log(`Creating index '${BOOK_INDEX}'...`)
await redisClient.ft.create(
  BOOK_INDEX,
  {
    title: { type: 'TEXT', AS: 'title' },
    author: { type: 'TEXT', AS: 'author' },
    genre: { type: 'TAG', AS: 'genre' },
    year: { type: 'NUMERIC', AS: 'year', SORTABLE: true }
  },
  {
    ON: 'HASH',
    PREFIX: BOOK_PREFIX
  }
)

// Insert every book as a Hash, pipelined.
console.log(`Inserting ${BOOKS.length} books...`)
const insertPromises = BOOKS.map(({ id, year, ...fields }) =>
  redisClient.hSet(`${BOOK_PREFIX}:${id}`, { ...fields, year: String(year) })
)
await Promise.all(insertPromises)

// Search the index in various ways.
console.log('Searching...\n')

const searchOptions = { LIMIT: { from: 0, size: 100 } }

// Search 1: all books.
const allQuery = '*'
const allResults = await redisClient.ft.search(BOOK_INDEX, allQuery, searchOptions)
logResults('All books', allResults)

// Search 2: all science-fiction books.
const sciFiQuery = '@genre:{science\\-fiction}'
const sciFiResults = await redisClient.ft.search(BOOK_INDEX, sciFiQuery, searchOptions)
logResults('\nScience-fiction books', sciFiResults)

// Search 3: books by Ursula K. Le Guin.
const leGuinQuery = '@author:(Ursula K. Le Guin)'
const leGuinResults = await redisClient.ft.search(BOOK_INDEX, leGuinQuery, searchOptions)
logResults('\nBooks by Ursula K. Le Guin', leGuinResults)

// Search 4: books with "darkness" or "blood" in the title.
const dramaticQuery = '@title:(darkness|blood)'
const dramaticResults = await redisClient.ft.search(BOOK_INDEX, dramaticQuery, searchOptions)
logResults('\nBooks with "darkness" or "blood" in the title', dramaticResults)

// Search 5: books published before 1970, sorted oldest first.
const classicQuery = '@year:[-inf 1969]'
const classicResults = await redisClient.ft.search(BOOK_INDEX, classicQuery, {
  ...searchOptions,
  SORTBY: { BY: 'year', DIRECTION: 'ASC' }
})
logResults('\nBooks published before 1970', classicResults)

// Disconnect.
await redisClient.close()
console.log('\nDone.')

// Helper function to log search results.
function logResults(label, results) {
  console.log(`${label} (${results.total}):`)
  for (const { value } of results.documents) {
    console.log(`  • ${value.year}  ${value.title} — ${value.author} (${value.genre})`)
  }
}
