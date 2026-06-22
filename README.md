# Blog Platform

A simple full-stack blog platform with user registration, login, posts, and comments.

## Features

- User registration and login
- JWT authentication
- Create, edit, delete blog posts
- Comment on posts
- SQLite database storage
- Frontend served from `public/`

## Run locally

1. Install dependencies

```bash
npm install
```

2. Start the server

```bash
npm run dev
```

3. Open http://localhost:4000

## Notes

- The database file `blog.db` is created automatically.
- Use `JWT_SECRET` environment variable to set a custom JWT secret.
