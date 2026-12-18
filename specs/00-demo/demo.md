This repository is a brand-new SvelteKit app that was generated using `npx sv`. I am planning to use this to connect to an Express backend to build a front-end web app. I am immigrating from an old repository that was built with Gatsby.js, so I am trying to learn how to replicate my previous work in a new framework.

## Spec

- Create a new route, `/demo`, that makes a GET request of a REST API located at `localhost:3000/media`. This endpoint should return a JSON object with 16 entries, and should be running when you get this request. In each JSON entry there should be a key/value pair called `imageURL`, which links to different image files (jpg, gif, webm, png).
- Create a component called `MediaDemo` that takes the URL from `imageURL` and renders it.
- Assume that this is all being done for demo purposes, and is therefore not permanent. As there is no testing framework, extensive testing isn't required--I will test it manuaully.
- If possible, write the implementation plan for this task while making comparisons and contrasts with React/Gatsby's model when relevant, so I can learn from them.

## Acceptance

- When a user accesses `/demo`, they should see all `MediaDemo` nodes from the `/media` call. (verified by user)