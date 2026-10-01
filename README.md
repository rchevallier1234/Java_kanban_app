# G-ING-900 Legacy

A **Node.js/Express** backend application for managing a list of items (todos) via a REST API.
This project is part of the **G-ING-900** module (Epitech Tek5) and demonstrates best practices in:
- Modular architecture
- Data persistence (MySQL)
- Automated testing (Jest)
- Continuous Integration (CI/CD)

---

## ✨ Features

- **Full CRUD** for items (todos):
  - Create, Read, Update, Delete items
  - Database persistence (MySQL)
- **REST API** with Express.js
- **Unit and integration tests** (Jest)
- **Error handling** and input validation

---

## 🛠️ Prerequisites

- Node.js **>= 18.x**
- npm **>= 9.x**
- (Optional) MySQL **>= 8.x** (if using MySQL persistence)

---

## ⚙️ Installation

1. Clone the repository

2. Install dependencies:
   ```bash
   npm install --prefix backend
   npm install --prefix frontend
   ```

3. (Optional) Set up MySQL database:
   - Create a database:
     ```sql
     CREATE DATABASE items_db;
     ```
   - Set environment variables:
     ```bash
     export MYSQL_HOST=localhost
     export MYSQL_USER=your_username
     export MYSQL_PASSWORD=your_password
     export MYSQL_DATABASE=items_db
     ```
---

## 🚀 Usage

### Start the API (development mode)
```bash
npm run dev --prefix backend
```
> The API starts on [http://localhost:3000](http://localhost:3000).

### Start the frontend (development mode)
```bash
npm run dev --prefix frontend
```
> The UI starts on [http://localhost:3001](http://localhost:3001).

### Start the Notifier (independent Redis subscriber)
```bash
npm run notifier --prefix backend
```
> This is Consumer 2. It subscribes to `domain.events.TaskAssigned` in its own process and **does not** start with the API. A crash here must not affect WebSocket board broadcasts.

### Start the WebSocket Handler (independent Redis subscriber)
```bash
npm run websocket --prefix backend
```
> This is Consumer 1. It subscribes to domain events in its own process and **does not** start the REST API. Redis connection drops are retried in-process.

`docker compose up` also starts the `websocket-handler` service next to Redis, listening on `ws://localhost:3002/ws` (see [WebSocket.md](./documentation/WebSocket.md)).

---

## 📚 Documentation

| Document               | Description                                                                 |
|------------------------|-----------------------------------------------------------------------------|
| **[CONTRIBUTING.md](./documentation/CONTRIBUTING.md)** | Contribution guidelines (commit conventions, code formatting)         |
| **[TESTING.md](./documentation/TESTING.md)**         | Testing policy (Jest, coverage, examples)                                |
| **[Event-Driven_Workflow_Architecture.md](./documentation/Event-Driven_Workflow_Architecture.md)** | Command → Redis → WebSocket / Notifier consumers |
| **[WebSocket.md](./documentation/WebSocket.md)**     | Realtime board sync: WebSocket Handler (Consumer 1) |
| **[Notifier.md](./documentation/Notifier.md)**       | Independent Redis Notifier subscriber (Consumer 2) |



> ✅ **Read before contributing**: These documents define the project standards.

---

## 🤝 Contributing

Contributions are welcome! Please refer to:
1. **[CONTRIBUTING.md](./documentation/CONTRIBUTING.md)** for commit conventions and code formatting.
2. **[TESTING.md](./documentation/TESTING.md)** for testing requirements.

### Steps to contribute:
1. Fork the repository
2. Create a branch (`git checkout -b feature/my-feature`)
3. Commit your changes (`git commit -m "feat(subject): add my feature"`)
4. Push to the branch (`git push origin feature/my-feature`)
5. Open a Pull Request
