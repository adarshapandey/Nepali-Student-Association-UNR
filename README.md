# Nepali Student Association (NSA) - University of Nevada, Reno

A community guide for incoming and current Nepali students at the University of Nevada, Reno.

Built with React and Vite, the site includes an administration interface for managing published content and photographs. It runs on Cloudflare Pages, with Pages Functions handling API requests, Workers KV storing published content, and Cloudflare D1 storing photos and coordinating publication.

## Features

- Community information and resources for Nepali students.
- Content management through a dedicated administrator interface.
- Editable pages and sections with support for reordering and renaming.
- Photo uploads and management through private D1 storage.
- Responsive interface for desktop and mobile devices.

## Technology Stack

| Technology | Purpose |
| --- | --- |
| React | Frontend interface |
| Vite | Development and build tooling |
| Cloudflare Pages | Application hosting |
| Cloudflare Pages Functions | Server-side API |
| Cloudflare Workers KV | Published content storage |
| Cloudflare D1 | Private photo storage and publish coordination |

## Local Development

Requires Node.js 24 and npm.

Clone the repository and run the following commands from the project root:

```sh
npm ci
npm run credentials -- local-admin .dev.vars
npm run dev:pages
```

Visit [localhost:8788/admin](http://localhost:8788/admin) and use the password printed by the credential generator. `npm run dev:pages` initializes the local D1 tables before starting Pages. If `.dev.vars` already exists, keep using the existing local credentials.

New photos are resized and compressed in the browser. The editor takes inputs up to 50 MiB, resizes the longest edge to at most 1,600 pixels, and reduces quality and dimensions further if needed. The API enforces a 1 MiB stored-photo limit.
