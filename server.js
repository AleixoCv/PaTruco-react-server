import express from "express";
import http from "http";
import { Server } from "socket.io";
import { TrucoGame } from "./game/TrucoLogic.js";
import { BlackjackGame } from "./game/BlackjackLogic.js";

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: "*" },
});

let trucoPlayers = [];
let blackjackPlayers = [];

let currentTruco = null;
let currentBlackjack = null;

io.on("connection", (socket) => {
  console.log(`Player conectado: ${socket.id}`);

  socket.on("joinGame", ({ name, mode }) => {
    console.log(`Jogador "${name}" entrou (${mode})`);

    const isHost =
      (mode === "truco" && trucoPlayers.length === 0) ||
      (mode === "blackjack" && blackjackPlayers.length === 0);

    const player = { id: socket.id, name, socket, isHost };

    if (mode === "truco") {
      trucoPlayers.push(player);

      if (trucoPlayers.length === 2) {
        console.log("Dois jogadores conectados. Iniciando partida de TRUCO...");
        currentTruco = new TrucoGame(trucoPlayers);

        io.emit("gameStart");
        setTimeout(() => currentTruco.updateAll(), 100);
      } else {
        socket.emit("waiting", true);
      }
    }

    if (mode === "blackjack") {
      blackjackPlayers.push(player);

      if (blackjackPlayers.length >= 2) {
        console.log("Dois jogadores conectados. Iniciando partida de BLACKJACK...");
        currentBlackjack = new BlackjackGame(blackjackPlayers, io);

        io.emit("gameStart");
        setTimeout(() => currentBlackjack.updateAll(), 100);
      } else {
        socket.emit("waiting", true);
      }
    }
  });

  socket.on("playCard", (cardIndex) => {
    if (currentTruco) currentTruco.playCard(socket.id, cardIndex);
  });

  socket.on("truco", (type) => {
    if (currentTruco) currentTruco.handleTruco(socket.id, type);
  });

  socket.on("hit", () => {
    if (currentBlackjack) currentBlackjack.hit(socket.id);
  });

  socket.on("stand", () => {
    if (currentBlackjack) currentBlackjack.stand(socket.id);
  });

  socket.on("startNewGame", () => {
    if (currentTruco) {
      console.log("Reiniciando partida de TRUCO...");
      currentTruco.resetGame();
      io.emit("newGame");
    }
    if (currentBlackjack) {
      console.log("Reiniciando partida de BLACKJACK...");
      currentBlackjack.resetGame();
      io.emit("newGame");
    }
  });

  socket.on("disconnect", () => {
    console.log(`Player saiu: ${socket.id}`);

    trucoPlayers = trucoPlayers.filter((p) => p.id !== socket.id);
    if (trucoPlayers.length < 2) {
      currentTruco = null;
      io.emit("waiting", true);
    }

    blackjackPlayers = blackjackPlayers.filter((p) => p.id !== socket.id);
    if (blackjackPlayers.length < 1) {
      currentBlackjack = null;
      io.emit("waiting", true);
    }
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});
