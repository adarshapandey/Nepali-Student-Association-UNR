# Nepali Student Association (NSA) - University of Nevada, Reno

A community guide for incoming and current Nepali students at the University of Nevada, Reno.

Built with React and Vite, the site includes an administration interface for managing published content and photographs. It is deployed on Cloudflare Pages, with Pages Functions handling API requests, Workers KV storing published content, and R2 providing private image storage.

## Features

- Community information and resources for Nepali students.
- Content management through a dedicated administrator interface.
- Editable pages and sections with support for reordering and renaming.
- Photo uploads and management through private R2 storage.
- Responsive interface for desktop and mobile devices.

## Technology Stack

| Technology | Purpose |
| --- | --- |
| React | Frontend interface |
| Vite | Development and build tooling |
| Cloudflare Pages | Application hosting |
| Cloudflare Pages Functions | Server-side API |
| Cloudflare Workers KV | Published content storage |
| Cloudflare R2 | Private photo storage |

## Local Development

Requires Node.js 24 and npm.

Clone the repository and run the following commands from the project root:

```sh
npm ci
npm run credentials -- local-admin .dev.vars
npm run dev:pages