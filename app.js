const authTokenKey = "blogPlatformToken";
let currentPostId = null;
let currentUser = null;

const userPanel = document.getElementById("user-panel");
const authSection = document.getElementById("auth-section");
const createPostSection = document.getElementById("create-post-section");
const postsList = document.getElementById("posts-list");
const detailsPanel = document.getElementById("details-panel");

const loginForm = document.getElementById("login-form");
const registerForm = document.getElementById("register-form");
const createPostForm = document.getElementById("create-post-form");

function getToken() {
  return localStorage.getItem(authTokenKey);
}

function setToken(token) {
  if (token) {
    localStorage.setItem(authTokenKey, token);
  } else {
    localStorage.removeItem(authTokenKey);
  }
}

function authHeaders() {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
    ...options,
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error || "API request failed");
  }
  return body;
}

function updateUI() {
  if (currentUser) {
    userPanel.innerHTML = `
      <span>Signed in as <strong>${currentUser.username}</strong></span>
      <button id="logout-button" class="secondary">Logout</button>
    `;
    authSection.classList.add("hidden");
    createPostSection.classList.remove("hidden");

    document.getElementById("logout-button").addEventListener("click", () => {
      setToken(null);
      currentUser = null;
      currentPostId = null;
      renderDetailsPanel(null);
      updateUI();
    });
  } else {
    userPanel.innerHTML = "";
    authSection.classList.remove("hidden");
    createPostSection.classList.add("hidden");
  }
}

function createPostCard(post) {
  const card = document.createElement("article");
  card.className = "post-card";
  card.innerHTML = `
    <h3>${post.title}</h3>
    <p>${post.author} • ${new Date(post.created_at).toLocaleString()}</p>
  `;
  card.addEventListener("click", () => loadPost(post.id));
  return card;
}

async function loadPosts() {
  try {
    const posts = await api("/api/posts");
    postsList.innerHTML = "";
    if (!posts.length) {
      postsList.textContent = "No posts yet. Create one to get started.";
      return;
    }
    posts.forEach((post) => postsList.appendChild(createPostCard(post)));
  } catch (error) {
    postsList.textContent = error.message;
  }
}

function renderDetailsPanel(post, comments = []) {
  if (!post) {
    detailsPanel.classList.add("hidden");
    detailsPanel.innerHTML = "";
    return;
  }

  const canEdit = currentUser && post.author_id === currentUser.id;

  detailsPanel.classList.remove("hidden");
  detailsPanel.innerHTML = `
    <div class="details-header">
      <h2>${post.title}</h2>
      <p class="meta">By ${post.author} • ${new Date(post.created_at).toLocaleString()}</p>
      <p>${post.content.replace(/\n/g, "<br>")}</p>
      ${canEdit ? `<div class="actions"><button id="edit-post-button" class="secondary">Edit</button><button id="delete-post-button" class="danger">Delete</button></div>` : ""}
      <section class="comments">
        <h3>Comments</h3>
        <div id="comments-list">${comments
          .map(
            (comment) => `
          <div class="comment">
            <p class="comment-body">${comment.body.replace(/\n/g, "<br>")}</p>
            <small>${comment.author} • ${new Date(comment.created_at).toLocaleString()}</small>
          </div>
        `,
          )
          .join("")}</div>
      </section>
      ${
        currentUser
          ? `
        <form id="comment-form">
          <label>Add a comment<textarea name="body" rows="3" required></textarea></label>
          <button type="submit">Post Comment</button>
        </form>
      `
          : `<p><em>Log in to leave a comment.</em></p>`
      }
    </div>
  `;

  if (canEdit) {
    document
      .getElementById("edit-post-button")
      .addEventListener("click", () => showEditForm(post));
    document
      .getElementById("delete-post-button")
      .addEventListener("click", () => deletePost(post.id));
  }

  const commentForm = document.getElementById("comment-form");
  if (commentForm) {
    commentForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const body = event.target.body.value.trim();
      if (!body) return;
      try {
        await api(`/api/posts/${post.id}/comments`, {
          method: "POST",
          body: JSON.stringify({ body }),
          headers: authHeaders(),
        });
        loadPost(post.id);
      } catch (error) {
        alert(error.message);
      }
      event.target.reset();
    });
  }
}

async function loadPost(id) {
  try {
    const [post, comments] = await Promise.all([
      api(`/api/posts/${id}`),
      api(`/api/posts/${id}/comments`),
    ]);
    currentPostId = id;
    renderDetailsPanel(post, comments);
  } catch (error) {
    detailsPanel.classList.remove("hidden");
    detailsPanel.innerHTML = `<p>${error.message}</p>`;
  }
}

function showEditForm(post) {
  detailsPanel.innerHTML = `
    <div class="details-header">
      <h2>Edit Post</h2>
      <form id="edit-post-form">
        <label>Title<input name="title" value="${post.title}" required /></label>
        <label>Content<textarea name="content" rows="5" required>${post.content}</textarea></label>
        <button type="submit">Save Changes</button>
        <button type="button" id="cancel-edit" class="secondary">Cancel</button>
      </form>
    </div>
  `;

  document
    .getElementById("cancel-edit")
    .addEventListener("click", () => loadPost(post.id));
  document
    .getElementById("edit-post-form")
    .addEventListener("submit", async (event) => {
      event.preventDefault();
      const title = event.target.title.value.trim();
      const content = event.target.content.value.trim();
      if (!title || !content) return;
      try {
        await api(`/api/posts/${post.id}`, {
          method: "PUT",
          body: JSON.stringify({ title, content }),
          headers: authHeaders(),
        });
        loadPost(post.id);
        loadPosts();
      } catch (error) {
        alert(error.message);
      }
    });
}

async function deletePost(id) {
  if (!confirm("Delete this post permanently?")) {
    return;
  }
  try {
    await api(`/api/posts/${id}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
    currentPostId = null;
    renderDetailsPanel(null);
    loadPosts();
  } catch (error) {
    alert(error.message);
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const username = formData.get("username").trim();
  const password = formData.get("password").trim();

  try {
    const result = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setToken(result.token);
    currentUser = { username: result.username };
    await loadCurrentUser();
    updateUI();
    loadPosts();
  } catch (error) {
    alert(error.message);
  }

  event.target.reset();
});

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const username = formData.get("username").trim();
  const password = formData.get("password").trim();

  try {
    const result = await api("/api/register", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setToken(result.token);
    currentUser = { username: result.username };
    await loadCurrentUser();
    updateUI();
    loadPosts();
  } catch (error) {
    alert(error.message);
  }

  event.target.reset();
});

createPostForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(event.target);
  const title = formData.get("title").trim();
  const content = formData.get("content").trim();

  if (!title || !content) {
    return;
  }

  try {
    const post = await api("/api/posts", {
      method: "POST",
      body: JSON.stringify({ title, content }),
      headers: authHeaders(),
    });
    event.target.reset();
    loadPosts();
    loadPost(post.id);
  } catch (error) {
    alert(error.message);
  }
});

async function loadCurrentUser() {
  if (!getToken()) {
    currentUser = null;
    return;
  }
  try {
    currentUser = await api("/api/me", { headers: authHeaders() });
  } catch (_) {
    setToken(null);
    currentUser = null;
  }
}

async function start() {
  await loadCurrentUser();
  updateUI();
  loadPosts();
}

start();
