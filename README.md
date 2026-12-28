# CHESS

Chess for two players, with a different turn system. Play one move, five consecutive moves, or an unlimited series before passing the turn. A check ends the series immediately.

![Lobby](docs/lobby.png)

## Run locally

Requires Node.js 20+ and a modern browser. No third-party dependencies.

```sh
npm test
npm start
```

Open `http://127.0.0.1:3000` in two independent browser sessions. Create a game, share its six-character room code, and join from the second session.

## Implementation

- JavaScript chess engine with server-side move validation, castling, promotion, en passant, checkmate and stalemate.
- Private two-player rooms, independent session tokens and long-polling synchronisation.
- Responsive browser interface with original SVG pieces.
- 14 automated tests covering rules and live HTTP sessions.

Rooms are stored in memory. A server restart clears them. There are no clocks or automated draws by repetition, material or the fifty-move rule.

The server binds to loopback by default. For remote play, use a reverse proxy with HTTPS and access control. See the [rules and deployment notes (RU)](docs/rules-and-deployment-ru.md).
