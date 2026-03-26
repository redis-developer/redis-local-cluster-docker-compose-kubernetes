# Sample App

A Node.js app that connects to a Redis cluster, seeds 45 books as Hashes, creates a search index, and runs several `FT.SEARCH` queries to demonstrate Redis's integrated search engine working across a cluster.

## Prerequisites

- [Node.js](https://nodejs.org/) 22+
- A running Redis cluster (see the [root README](../README.md))

## Setup

```bash
npm install
```

## Usage

```bash
npm run start:docker    # connect to the Docker Compose cluster (ports 7001–7006)
npm run start:k8s       # connect to the Kubernetes cluster (ports 30001–30006)
```

## What It Does

1. Connects to the cluster
2. Flushes all data and drops any existing search index
3. Creates a search index on `book:` Hashes with fields for title, author, genre, and year
4. Inserts 45 books
5. Runs five search queries:
   - All books
   - Science-fiction books (tag filter)
   - Books by Ursula K. Le Guin (full-text author search)
   - Books with "darkness" or "blood" in the title (full-text OR search)
   - Books published before 1970 (numeric range, sorted by year)

## Configuration

Connection settings are loaded from `.env` files using Node's `--env-file` flag. Each file defines:

- `REDIS_ROOT_NODE_n` — the `localhost:port` the app connects to
- `REDIS_NODE_MAP_n` — the internal hostname Redis announces for that node

The node map is only needed when the app runs outside the container network (i.e., on the host machine). It translates internal cluster hostnames back to reachable `localhost` ports.
