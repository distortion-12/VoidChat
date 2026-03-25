# VoidChat

A real-time messaging application built with React and Node.js, featuring WebSocket communication for instant message delivery.

## Features

- **Real-time Messaging**: Instant message delivery using Socket.io
- **User Authentication**: Secure login with JWT and bcryptjs password hashing
- **Multiple Chats**: Support for one-on-one and group conversations
- **User Status**: Online/offline status tracking
- **Message History**: All conversations are persisted in the database

## Tech Stack

### Frontend
- **Framework**: React 18.3
- **Build Tool**: Vite 5.4
- **Real-time Communication**: Socket.io Client 4.8
- **Styling**: CSS

### Backend
- **Runtime**: Node.js
- **Framework**: Express 4.21
- **Real-time Communication**: Socket.io 4.8
- **Database**: NeDB 4.1 (Embedded NoSQL database)
- **Authentication**: JWT 9.0 & Bcryptjs 2.4
- **CORS**: CORS 2.8

## Project Structure

```
VoidChat/
├── client/                 # React frontend
│   ├── src/
│   │   ├── App.jsx        # Main app component
│   │   ├── main.jsx       # Entry point
│   │   ├── socket.js      # Socket.io configuration
│   │   └── styles.css     # Global styles
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
├── server/                 # Node.js backend
│   ├── server.js          # Express & Socket.io setup
│   ├── data/              # NeDB data storage
│   └── package.json
└── README.md
```

## Getting Started

### Prerequisites
- Node.js (v16 or higher)
- npm or yarn

### Installation

1. **Clone the repository**
```bash
git clone https://github.com/distortion-12/VoidChat.git
cd VoidChat
```

2. **Install server dependencies**
```bash
cd server
npm install
```

3. **Install client dependencies**
```bash
cd ../client
npm install
```

### Running the Application

#### Start the Server
```bash
cd server
npm run dev
# or
npm start
```
The server will run on `http://localhost:4000` (configurable via PORT env variable)

#### Start the Client (in a new terminal)
```bash
cd client
npm run dev
```
The client will run on `http://localhost:5173` (Vite default)

### Environment Variables

#### Server (server/)
```env
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
JWT_SECRET=voidchat_dev_secret
```

#### Client (client/)
```env
VITE_SERVER_URL=http://localhost:4000
```

## Available Scripts

### Client
- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build

### Server
- `npm run dev` - Start server with Node
- `npm start` - Start server

## API/Socket Events

The application uses Socket.io for real-time communication. Core events include message sending, status updates, and chat management.

## Database

The application uses NeDB, an embedded NoSQL database. Data is stored in the `server/data/` directory:
- `users.db` - User accounts and credentials
- `chats.db` - Chat/conversation data
- `messages.db` - Message history

## Security Features

- **Password Hashing**: Bcryptjs for secure password storage
- **JWT Authentication**: Token-based user authentication
- **CORS**: Cross-Origin Resource Sharing configured

## License

This project is private

## Author

Created by distortion-12

---

For issues or contributions, please reach out to the project maintainer.
