const express = require("express");
const bodyParser = require("body-parser");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const sqlite3 = require("sqlite3").verbose();
const path = require("path");

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || "blog-secret-key";
const dbFile = path.join(__dirname, "blog.db");

const db = new sqlite3.Database(dbFile, (err) => {
  if (err) {
    console.error("Failed to open database:", err.message);
    process.exit(1);
  }
});

app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, "public")));

function initSchema() {
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY(author_id) REFERENCES users(id)
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL,
      author_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY(post_id) REFERENCES posts(id),
      FOREIGN KEY(author_id) REFERENCES users(id)
    )`);
  });
}

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authentication required" });
  }

  const token = authHeader.slice(7);
  jwt.verify(token, JWT_SECRET, (err, payload) => {
    if (err) {
      return res.status(401).json({ error: "Invalid token" });
    }

    req.user = payload;
    next();
  });
}

app.post("/api/register", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password || password.length < 6) {
    return res
      .status(400)
      .json({
        error:
          "Username and password are required. Password must be at least 6 characters.",
      });
  }

  try {
    const hashed = await bcrypt.hash(password, 10);
    const createdAt = new Date().toISOString();

    db.run(
      "INSERT INTO users (username, password) VALUES (?, ?)",
      [username, hashed],
      function (err) {
        if (err) {
          if (err.code === "SQLITE_CONSTRAINT_UNIQUE") {
            return res.status(400).json({ error: "Username already exists" });
          }
          return res.status(500).json({ error: "Failed to create user" });
        }

        const token = jwt.sign({ id: this.lastID, username }, JWT_SECRET, {
          expiresIn: "12h",
        });
        res.json({ token, username });
      },
    );
  } catch (err) {
    res.status(500).json({ error: "Could not register user" });
  }
});

app.post("/api/login", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res
      .status(400)
      .json({ error: "Username and password are required" });
  }

  db.get(
    "SELECT id, username, password FROM users WHERE username = ?",
    [username],
    async (err, user) => {
      if (err) {
        return res.status(500).json({ error: "Login failed" });
      }
      if (!user) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const match = await bcrypt.compare(password, user.password);
      if (!match) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const token = jwt.sign(
        { id: user.id, username: user.username },
        JWT_SECRET,
        {
          expiresIn: "12h",
        },
      );
      res.json({ token, username: user.username });
    },
  );
});

app.get("/api/me", authenticate, (req, res) => {
  res.json({ id: req.user.id, username: req.user.username });
});

app.get("/api/posts", (req, res) => {
  db.all(
    `SELECT p.id, p.title, p.content, p.created_at, p.updated_at, u.username AS author
     FROM posts p
     JOIN users u ON p.author_id = u.id
     ORDER BY p.created_at DESC`,
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: "Could not load posts" });
      }
      res.json(rows);
    },
  );
});

app.get("/api/posts/:id", (req, res) => {
  const { id } = req.params;
  db.get(
    `SELECT p.id, p.title, p.content, p.created_at, p.updated_at, u.username AS author, p.author_id
     FROM posts p
     JOIN users u ON p.author_id = u.id
     WHERE p.id = ?`,
    [id],
    (err, post) => {
      if (err) {
        return res.status(500).json({ error: "Could not load post" });
      }
      if (!post) {
        return res.status(404).json({ error: "Post not found" });
      }
      res.json(post);
    },
  );
});

app.post("/api/posts", authenticate, (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: "Title and content are required" });
  }

  const now = new Date().toISOString();
  db.run(
    "INSERT INTO posts (author_id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    [req.user.id, title, content, now, now],
    function (err) {
      if (err) {
        return res.status(500).json({ error: "Could not create post" });
      }
      res
        .status(201)
        .json({
          id: this.lastID,
          title,
          content,
          created_at: now,
          updated_at: now,
          author: req.user.username,
          author_id: req.user.id,
        });
    },
  );
});

app.put("/api/posts/:id", authenticate, (req, res) => {
  const { id } = req.params;
  const { title, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: "Title and content are required" });
  }

  db.get("SELECT author_id FROM posts WHERE id = ?", [id], (err, row) => {
    if (err) {
      return res.status(500).json({ error: "Could not update post" });
    }
    if (!row) {
      return res.status(404).json({ error: "Post not found" });
    }
    if (row.author_id !== req.user.id) {
      return res
        .status(403)
        .json({ error: "You can only edit your own posts" });
    }

    const now = new Date().toISOString();
    db.run(
      "UPDATE posts SET title = ?, content = ?, updated_at = ? WHERE id = ?",
      [title, content, now, id],
      function (err) {
        if (err) {
          return res.status(500).json({ error: "Could not save changes" });
        }
        res.json({ id: Number(id), title, content, updated_at: now });
      },
    );
  });
});

app.delete("/api/posts/:id", authenticate, (req, res) => {
  const { id } = req.params;
  db.get("SELECT author_id FROM posts WHERE id = ?", [id], (err, row) => {
    if (err) {
      return res.status(500).json({ error: "Could not delete post" });
    }
    if (!row) {
      return res.status(404).json({ error: "Post not found" });
    }
    if (row.author_id !== req.user.id) {
      return res
        .status(403)
        .json({ error: "You can only delete your own posts" });
    }

    db.run("DELETE FROM comments WHERE post_id = ?", [id], (err) => {
      if (err) {
        return res
          .status(500)
          .json({ error: "Could not delete post comments" });
      }
      db.run("DELETE FROM posts WHERE id = ?", [id], function (err) {
        if (err) {
          return res.status(500).json({ error: "Could not delete post" });
        }
        res.json({ message: "Post deleted" });
      });
    });
  });
});

app.get("/api/posts/:id/comments", (req, res) => {
  const { id } = req.params;
  db.all(
    `SELECT c.id, c.body, c.created_at, u.username AS author
     FROM comments c
     JOIN users u ON c.author_id = u.id
     WHERE c.post_id = ?
     ORDER BY c.created_at ASC`,
    [id],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: "Could not load comments" });
      }
      res.json(rows);
    },
  );
});

app.post("/api/posts/:id/comments", authenticate, (req, res) => {
  const { id } = req.params;
  const { body } = req.body;
  if (!body) {
    return res.status(400).json({ error: "Comment text is required" });
  }

  const createdAt = new Date().toISOString();
  db.get("SELECT id FROM posts WHERE id = ?", [id], (err, post) => {
    if (err) {
      return res.status(500).json({ error: "Could not add comment" });
    }
    if (!post) {
      return res.status(404).json({ error: "Post not found" });
    }

    db.run(
      "INSERT INTO comments (post_id, author_id, body, created_at) VALUES (?, ?, ?, ?)",
      [id, req.user.id, body, createdAt],
      function (err) {
        if (err) {
          return res.status(500).json({ error: "Could not save comment" });
        }
        res
          .status(201)
          .json({
            id: this.lastID,
            post_id: Number(id),
            author: req.user.username,
            body,
            created_at: createdAt,
          });
      },
    );
  });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

initSchema();

app.listen(PORT, () => {
  console.log(`Blog platform running on http://localhost:${PORT}`);
});
