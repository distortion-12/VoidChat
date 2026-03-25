import { useEffect, useMemo, useRef, useState } from "react";
import { connectSocket, disconnectSocket, getSocket } from "./socket";

const SERVER_URL = import.meta.env.VITE_SERVER_URL || "http://localhost:4000";
const AUTH_STORAGE_KEY = "voidchat_auth";

const initialChats = [
  {
    id: "1",
    name: "Aman Sharma",
    status: "online",
    unread: 2,
    messages: [
      { id: 1, from: "them", text: "Hey, are we still on for tonight?", time: "09:15 PM" },
      { id: 2, from: "me", text: "Yes, I will be there by 10.", time: "09:16 PM" },
      { id: 3, from: "them", text: "Perfect. See you 👌", time: "09:17 PM" }
    ]
  },
  {
    id: "2",
    name: "Design Team",
    status: "5 members",
    unread: 0,
    messages: [
      { id: 1, from: "them", text: "Updated chat screen mockup is uploaded.", time: "07:45 PM" },
      { id: 2, from: "me", text: "Great, I will review now.", time: "07:50 PM" }
    ]
  },
  {
    id: "3",
    name: "Riya",
    status: "last seen 1h ago",
    unread: 1,
    messages: [{ id: 1, from: "them", text: "Send me the build when ready.", time: "06:04 PM" }]
  }
];

function App() {
  const [chats, setChats] = useState(initialChats);
  const [activeChatId, setActiveChatId] = useState(initialChats[0].id);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [showChatList, setShowChatList] = useState(true);
  const [authMode, setAuthMode] = useState("login");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authForm, setAuthForm] = useState({
    name: "",
    username: "",
    email: "",
    identifier: "",
    password: ""
  });
  const [auth, setAuth] = useState(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch (_error) {
      return null;
    }
  });
  const [publicProfile, setPublicProfile] = useState({
    loading: false,
    user: null,
    error: ""
  });
  const [newChatUsername, setNewChatUsername] = useState("");
  const [startChatLoading, setStartChatLoading] = useState(false);
  const [startChatError, setStartChatError] = useState("");
  const activeChatIdRef = useRef(activeChatId);

  const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
  const viewedUsername = pathname.startsWith("/u/")
    ? decodeURIComponent(pathname.replace("/u/", "")).trim().toLowerCase()
    : "";

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    if (auth) {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
      return;
    }

    localStorage.removeItem(AUTH_STORAGE_KEY);
  }, [auth]);

  useEffect(() => {
    if (!viewedUsername) {
      setPublicProfile({
        loading: false,
        user: null,
        error: ""
      });
      return;
    }

    let isCancelled = false;
    setPublicProfile({
      loading: true,
      user: null,
      error: ""
    });

    fetch(`${SERVER_URL}/api/users/by-username/${encodeURIComponent(viewedUsername)}`)
      .then((response) => response.json().then((data) => ({ ok: response.ok, data })))
      .then(({ ok, data }) => {
        if (isCancelled) {
          return;
        }

        if (!ok) {
          setPublicProfile({
            loading: false,
            user: null,
            error: data.message || "Profile not found"
          });
          return;
        }

        setPublicProfile({
          loading: false,
          user: data.user,
          error: ""
        });
      })
      .catch(() => {
        if (isCancelled) {
          return;
        }

        setPublicProfile({
          loading: false,
          user: null,
          error: "Unable to load profile"
        });
      });

    return () => {
      isCancelled = true;
    };
  }, [viewedUsername]);

  const filteredChats = useMemo(() => {
    const term = search.toLowerCase();
    return chats.filter((chat) => chat.name.toLowerCase().includes(term));
  }, [chats, search]);

  const activeChat = chats.find((chat) => chat.id === activeChatId);

  useEffect(() => {
    if (!auth?.token || !auth?.user) {
      disconnectSocket();
      return;
    }

    const connectedSocket = connectSocket(auth.token);

    const joinAllChats = () => {
      initialChats.forEach((chat) => {
        connectedSocket.emit("join_chat", chat.id);
      });
    };

    if (connectedSocket.connected) {
      joinAllChats();
    }

    const onReceiveMessage = (incomingMessage) => {
      setChats((prevChats) =>
        {
          const fromMe = incomingMessage.senderId === auth.user.id;
          const nextMessage = {
            id: incomingMessage.id,
            from: fromMe ? "me" : "them",
            text: incomingMessage.text,
            time: new Date(incomingMessage.timestamp).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit"
            })
          };

          const existingChat = prevChats.find((chat) => chat.id === incomingMessage.chatId);
          if (!existingChat) {
            const createdChat = {
              id: incomingMessage.chatId,
              name: incomingMessage.senderName || incomingMessage.senderUsername || "New Chat",
              status: incomingMessage.senderUsername ? `@${incomingMessage.senderUsername}` : "online",
              unread: fromMe || activeChatIdRef.current === incomingMessage.chatId ? 0 : 1,
              messages: [nextMessage]
            };

            return [createdChat, ...prevChats];
          }

          return prevChats.map((chat) => {
            if (chat.id !== incomingMessage.chatId) {
              return chat;
            }

            const isActive = chat.id === activeChatIdRef.current;

            return {
              ...chat,
              unread: fromMe || isActive ? 0 : chat.unread + 1,
              messages: [...chat.messages, nextMessage]
            };
          });
        }
      );
    };

    const onConnectError = () => {
      setAuthError("Session invalid. Please sign in again.");
      setAuth(null);
    };

    connectedSocket.on("connect", joinAllChats);
    connectedSocket.on("receive_message", onReceiveMessage);
    connectedSocket.on("connect_error", onConnectError);

    return () => {
      connectedSocket.off("connect", joinAllChats);
      connectedSocket.off("receive_message", onReceiveMessage);
      connectedSocket.off("connect_error", onConnectError);
    };
  }, [auth]);

  useEffect(() => {
    if (!auth?.token || !auth?.user) {
      return;
    }

    const connectedSocket = getSocket();
    if (!connectedSocket) {
      return;
    }

    chats.forEach((chat) => {
      connectedSocket.emit("join_chat", chat.id);
    });
  }, [auth, chats]);

  const selectChat = (id) => {
    setActiveChatId(id);
    setShowChatList(false);
    setChats((prevChats) => prevChats.map((chat) => (chat.id === id ? { ...chat, unread: 0 } : chat)));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const text = draft.trim();

    if (!text || !activeChat) {
      return;
    }

    const connectedSocket = getSocket();
    if (!connectedSocket?.connected) {
      setAuthError("Connection lost. Please refresh and sign in again.");
      return;
    }

    connectedSocket.emit("send_message", {
      chatId: activeChat.id,
      text
    });

    setDraft("");
  };

  const handleStartChat = async (event) => {
    event.preventDefault();

    const username = newChatUsername.trim().replace(/^@+/, "").toLowerCase();
    if (!username || !auth?.token) {
      return;
    }

    setStartChatLoading(true);
    setStartChatError("");

    try {
      const response = await fetch(`${SERVER_URL}/api/chats/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${auth.token}`
        },
        body: JSON.stringify({ username })
      });

      const data = await response.json();

      if (!response.ok) {
        setStartChatError(data.message || "Unable to start chat");
        setStartChatLoading(false);
        return;
      }

      const createdChat = {
        id: data.chat.id,
        name: data.chat.name,
        status: `@${data.chat.username}`,
        unread: 0,
        messages: []
      };

      setChats((prevChats) => {
        const existing = prevChats.find((chat) => chat.id === createdChat.id);
        if (existing) {
          return prevChats;
        }

        return [createdChat, ...prevChats];
      });
      setActiveChatId(data.chat.id);
      setShowChatList(false);
      setNewChatUsername("");
    } catch (_error) {
      setStartChatError("Could not connect to server");
    } finally {
      setStartChatLoading(false);
    }
  };

  const onAuthFieldChange = (field, value) => {
    setAuthForm((prevForm) => ({
      ...prevForm,
      [field]: value
    }));
  };

  const handleAuthSubmit = async (event) => {
    event.preventDefault();
    setAuthLoading(true);
    setAuthError("");

    const endpoint = authMode === "signup" ? "/api/auth/signup" : "/api/auth/login";
    const payload =
      authMode === "signup"
        ? {
            name: authForm.name,
            username: authForm.username,
            email: authForm.email,
            password: authForm.password
          }
        : {
            identifier: authForm.identifier,
            password: authForm.password
          };

    try {
      const response = await fetch(`${SERVER_URL}${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (!response.ok) {
        setAuthError(data.message || "Authentication failed");
        setAuthLoading(false);
        return;
      }

      const newAuth = { token: data.token, user: data.user };
      setAuth(newAuth);

      try {
        const chatsResponse = await fetch(`${SERVER_URL}/api/chats`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${data.token}`
          }
        });

        if (chatsResponse.ok) {
          const chatsData = await chatsResponse.json();
          const userChats = chatsData.chats.map((chat) => ({
            id: chat.id,
            name: chat.name,
            status: chat.status || "online",
            unread: 0,
            messages: (chat.messages || []).map((msg) => ({
              id: msg.id,
              from: msg.senderId === data.user.id ? "me" : "them",
              text: msg.text,
              time: new Date(msg.timestamp).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit"
              })
            }))
          }));

          setChats(userChats.length > 0 ? userChats : initialChats);
          if (userChats.length > 0) {
            setActiveChatId(userChats[0].id);
          }
        }
      } catch (_error) {
      }

      setAuthForm({
        name: "",
        username: "",
        email: "",
        identifier: "",
        password: ""
      });
      if (viewedUsername && typeof window !== "undefined") {
        window.history.replaceState({}, "", "/");
      }
    } catch (_error) {
      setAuthError("Unable to connect to server");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    disconnectSocket();
    setAuth(null);
    setChats(initialChats);
    setDraft("");
  };

  const renderPublicProfileCard = () => {
    if (!viewedUsername) {
      return null;
    }

    return (
      <div className="public-profile-card">
        <h2>Public Profile</h2>
        {publicProfile.loading ? <p>Loading profile...</p> : null}
        {publicProfile.error ? <p>{publicProfile.error}</p> : null}
        {publicProfile.user ? (
          <div>
            <p>{publicProfile.user.name}</p>
            <p>@{publicProfile.user.username}</p>
          </div>
        ) : null}
      </div>
    );
  };

  if (!auth) {
    return (
      <div className="auth-shell">
        <div className="auth-card-wrap">
          {renderPublicProfileCard()}
          <form className="auth-card" onSubmit={handleAuthSubmit}>
            <h1>VoidChat</h1>
            <p>Sign in first to start chatting in real time.</p>

            <div className="auth-mode-tabs">
              <button
                className={authMode === "login" ? "tab-btn active" : "tab-btn"}
                type="button"
                onClick={() => setAuthMode("login")}
              >
                Login
              </button>
              <button
                className={authMode === "signup" ? "tab-btn active" : "tab-btn"}
                type="button"
                onClick={() => setAuthMode("signup")}
              >
                Sign Up
              </button>
            </div>

            {authMode === "signup" ? (
              <>
                <input
                  type="text"
                  placeholder="Full name"
                  value={authForm.name}
                  onChange={(event) => onAuthFieldChange("name", event.target.value)}
                  required
                />
                <input
                  type="text"
                  placeholder="Username (e.g. ram.void)"
                  value={authForm.username}
                  onChange={(event) => onAuthFieldChange("username", event.target.value.toLowerCase())}
                  required
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={authForm.email}
                  onChange={(event) => onAuthFieldChange("email", event.target.value)}
                  required
                />
              </>
            ) : (
              <input
                type="text"
                placeholder="Username or email"
                value={authForm.identifier}
                onChange={(event) => onAuthFieldChange("identifier", event.target.value)}
                required
              />
            )}

            <input
              type="password"
              placeholder="Password"
              value={authForm.password}
              onChange={(event) => onAuthFieldChange("password", event.target.value)}
              required
            />

            {authError ? <p className="auth-error">{authError}</p> : null}
            <button className="send-btn auth-submit" type="submit" disabled={authLoading}>
              {authLoading ? "Please wait..." : authMode === "signup" ? "Create Account" : "Login"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const publicUrl = `${window.location.origin}/u/${auth.user.username}`;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${showChatList ? "show" : "hide-mobile"}`}>
        <header className="sidebar-top">
          <div className="user-pill">
            <div className="avatar">{auth.user.name.slice(0, 2).toUpperCase()}</div>
            <div>
              <h1>VoidChat</h1>
              <p>@{auth.user.username}</p>
            </div>
          </div>
          <div className="top-actions">
            <button className="icon-btn" type="button" aria-label="Sign out" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        </header>

        <div className="profile-url-wrap">
          <span>Your profile URL</span>
          <a href={publicUrl} target="_blank" rel="noreferrer">
            {publicUrl}
          </a>
        </div>

        <div className="search-wrap">
          <input
            type="text"
            placeholder="Search chats"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        <form className="new-chat-wrap" onSubmit={handleStartChat}>
          <input
            type="text"
            placeholder="Start chat by @username"
            value={newChatUsername}
            onChange={(event) => setNewChatUsername(event.target.value)}
          />
          <button className="icon-btn" type="submit" disabled={startChatLoading}>
            {startChatLoading ? "..." : "Start"}
          </button>
        </form>
        {startChatError ? <p className="start-chat-error">{startChatError}</p> : null}

        <nav className="chat-list">
          {filteredChats.map((chat) => {
            const preview = chat.messages.at(-1)?.text ?? "No messages yet";
            const time = chat.messages.at(-1)?.time ?? "";
            const isActive = chat.id === activeChatId;

            return (
              <button
                key={chat.id}
                className={`chat-item ${isActive ? "active" : ""}`}
                type="button"
                onClick={() => selectChat(chat.id)}
              >
                <div className="avatar">{chat.name.slice(0, 2).toUpperCase()}</div>
                <div className="chat-meta">
                  <div className="chat-meta-top">
                    <span className="chat-name">{chat.name}</span>
                    <span className="chat-time">{time}</span>
                  </div>
                  <div className="chat-preview">{preview}</div>
                </div>
                {chat.unread > 0 ? <span className="unread-pill">{chat.unread}</span> : null}
              </button>
            );
          })}
        </nav>
      </aside>

      <main className="chat-area">
        <header className="chat-header">
          {activeChat ? (
            <div className="header-row">
              <div className="header-left">
                <button
                  className="icon-btn mobile-only"
                  type="button"
                  aria-label="Back to chats"
                  onClick={() => setShowChatList(true)}
                >
                  ←
                </button>
                <div>
                  <h2>{activeChat.name}</h2>
                  <p>{activeChat.status}</p>
                </div>
              </div>
              <div>
                <button className="icon-btn" type="button" aria-label="Call">
                  📞
                </button>
                <button className="icon-btn" type="button" aria-label="Video">
                  🎥
                </button>
              </div>
            </div>
          ) : null}
        </header>

        <section className="messages">
          {activeChat?.messages.map((message) => (
            <article key={message.id} className={`bubble ${message.from === "me" ? "outgoing" : "incoming"}`}>
              <div>{message.text}</div>
              <div className="bubble-footer">{message.time}</div>
            </article>
          ))}
        </section>

        <form className="composer" onSubmit={handleSubmit}>
          <button type="button" className="icon-btn" aria-label="Emoji">
            😊
          </button>
          <button type="button" className="icon-btn" aria-label="Attach">
            📎
          </button>
          <input
            type="text"
            placeholder="Type a message..."
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button className="send-btn" type="submit">
            Send
          </button>
        </form>
      </main>
    </div>
  );
}

export default App;
