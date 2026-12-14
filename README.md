# Product Age

A small app to check how old my tech products I own are.

## Setup

- Clone this repo.
- Optionally create a JSON file at `data/products.json` with an array of products as such (it will be created automatically if missing):

```json
[
  {
    "name": "iPhone 15",
    "purchaseDate": "January 1, 2024",
    "purchasePrice": 800
  }
]
```

Products can also be added, edited, and removed from the website. Changes are saved back to `data/products.json`, and each product is given an `id` field so it can be referenced.

- Install dependencies: `npm install`
- Run the app: `npm run dev` or `npm run prod`

This is a Fastify app. See the [docs](https://www.fastify.io/docs/latest/) for more information about configuring and running the app.
