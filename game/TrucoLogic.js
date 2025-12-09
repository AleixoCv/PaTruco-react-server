export class TrucoGame {
  constructor(players) {
    this.players = players;
    this.round = 1;
    this.hands = {};
    this.playedCards = [];
    this.currentPlayer = players[0].id;
    this.currentHandValue = 1;
    this.trucoStage = 0;
    this.trucoRequestedBy = null;
    this.isTrucoActive = false;
    this.winner = null;
    this.history = [];
    this.roundWins = { [players[0].id]: 0, [players[1].id]: 0 };

    this.players.forEach((p) => (p.score = 0));

    this.dealCards();
  }

  dealCards() {
    const deck = this.generateDeck();
    this.players.forEach((player, i) => {
      this.hands[player.id] = deck.slice(i * 3, i * 3 + 3);
    });
  }

  generateDeck() {
    const suits = ["clubs", "hearts", "spades", "diamonds"];
    const values = [4, 5, 6, 7, "Q", "J", "K", "A", 2, 3];
    const deck = [];

    for (const suit of suits) {
      for (const value of values) {
        deck.push({ suit, rank: value });
      }
    }

    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }

    return deck;
  }

  playCard(playerId, cardIndex) {
    if (playerId !== this.currentPlayer) return;

    const card = this.hands[playerId][cardIndex];
    if (!card) return;

    this.playedCards.push({ playerId, card });
    this.hands[playerId].splice(cardIndex, 1);

    if (this.playedCards.length === 2) {
      this.resolveRound();
    } else {
      this.passTurn();
    }

    this.updateAll();
  }

  passTurn() {
    const idx = this.players.findIndex((p) => p.id === this.currentPlayer);
    this.currentPlayer = this.players[(idx + 1) % this.players.length].id;
  }

  resolveRound() {
    const [c1, c2] = this.playedCards;
    const winner = this.compareCards(c1.card, c2.card);
    const winnerPlayer = winner === 1 ? this.players[0] : this.players[1];

    this.history.push({
      round: this.round,
      winner: winnerPlayer.name,
      cards: [c1.card, c2.card],
      value: this.currentHandValue,
    });

    this.roundWins[winnerPlayer.id]++;

    const p1Wins = this.roundWins[this.players[0].id];
    const p2Wins = this.roundWins[this.players[1].id];

    if (p1Wins === 2 || p2Wins === 2) {
      this.handleHandWinner(p1Wins === 2 ? this.players[0] : this.players[1]);
      return;
    }

    this.currentPlayer = winnerPlayer.id;
    this.round++;
    this.playedCards = [];
    this.updateAll();
  }

  handleHandWinner(winnerPlayer) {
    let points = null;

    if (this.currentHandValue > 1) {
      points = this.currentHandValue / 3;
    }

    const pointsEarned = points || 1;

    winnerPlayer.score += pointsEarned;

    this.history.push({
      round: this.round,
      winner: `${winnerPlayer.name} venceu a mão!`,
      cards: [],
      value: this.currentHandValue,
    });

    if (winnerPlayer.score >= 3) {
      this.winner = winnerPlayer;
      this.broadcastMessage(`🏆 ${winnerPlayer.name} venceu o jogo!`);

      this.players.forEach((p) => {
        p.socket.emit("gameOver", {
          winner: winnerPlayer.name,
          isHost: p.isHost,
        });
      });

      this.updateAll();
      return;
    }

    this.resetHand(winnerPlayer);
  }

  resetHand(startingPlayer) {
    this.round = 1;
    this.playedCards = [];
    this.currentPlayer = startingPlayer.id;
    this.roundWins = { [this.players[0].id]: 0, [this.players[1].id]: 0 };
    this.trucoStage = 0;
    this.trucoRequestedBy = null;
    this.isTrucoActive = false;
    this.winner = null;

    this.dealCards();
    this.updateAll();
  }

  compareCards(cardA, cardB) {
    const order = [4, 5, 6, 7, "Q", "J", "K", "A", 2, 3];
    const idxA = order.indexOf(cardA.rank);
    const idxB = order.indexOf(cardB.rank);
    return idxA > idxB ? 1 : 2;
  }

  broadcastMessage(message) {
    this.players.forEach((p) => p.socket.emit("gameMessage", { message }));
  }

  getMaskedState(forPlayerId) {
    const playersData = this.players.map((p) => {
      const hand = this.hands[p.id] || [];

      return {
        id: p.id,
        name: p.name,
        score: p.score || 0,
        hand: p.id === forPlayerId ? hand : hand.map(() => null),
      };
    });

    const tableCards = this.playedCards.map((p) => ({
      playerId: p.playerId,
      card: p.card,
      hidden: this.playedCards.length < 2,
    }));

    return {
      players: playersData,
      table: tableCards,
      turn: this.currentPlayer,
      trucoValue: this.currentHandValue,
      history: this.history,
    };
  }

  updateAll() {
    this.players.forEach((p) => {
      p.socket.emit("gameUpdate", this.getMaskedState(p.id));
    });
  }

  handleTruco(playerId, type) {
    const player = this.players.find((p) => p.id === playerId);
    if (!player) return;

    if (!this.isTrucoActive && (type === "accept" || type === "deny")) {
      player.socket.emit("gameMessage", {
        message: "Nenhum pedido de truco foi feito!",
      });
      return;
    }

    if (type === "call") {
      if (this.currentHandValue >= 12) {
        player.socket.emit("gameMessage", {
          message: "O valor máximo (12 pontos) já foi atingido!",
        });
        return;
      }

      if (this.isTrucoActive) {
        player.socket.emit("gameMessage", {
          message: "⚠️ Já existe um pedido de truco ativo!",
        });
        return;
      }

      let nextValue = 1;
      let stageName = "";

      switch (this.currentHandValue) {
        case 1:
          nextValue = 3;
          stageName = "Truco";
          break;
        case 3:
          nextValue = 6;
          stageName = "Seis";
          break;
        case 6:
          nextValue = 12;
          stageName = "Doze";
          break;
        default:
          player.socket.emit("gameMessage", {
            message: "O valor máximo (12 pontos) já foi atingido!",
          });
          return;
      }

      this.isTrucoActive = true;
      this.trucoRequestedBy = playerId;
      this.pendingValue = nextValue;
      this.trucoStage = stageName;

      this.broadcastMessage(`${player.name} pediu ${stageName}!`);
      return;
    }

    if (type === "accept") {
      if (playerId === this.trucoRequestedBy) {
        player.socket.emit("gameMessage", {
          message: "Você não pode aceitar o próprio pedido de truco!",
        });
        return;
      }

      this.currentHandValue = this.pendingValue || this.currentHandValue;

      let trucoBonus = 0;
      switch (this.currentHandValue) {
        case 3:
          trucoBonus = 1;
          break;
        case 6:
          trucoBonus = 2;
          break;
        case 12:
          trucoBonus = 4;
          break;
      }

      const caller = this.players.find((p) => p.id === this.trucoRequestedBy);

      this.broadcastMessage(
        `${player.name} aceitou ${this.trucoStage}! Agora vale ${this.currentHandValue} pontos!`
      );

      this.isTrucoActive = false;
      this.trucoRequestedBy = null;
      this.pendingValue = null;
      this.trucoStage = null;
      this.updateAll();
      return;
    }

    if (type === "deny") {
      if (playerId === this.trucoRequestedBy) {
        player.socket.emit("gameMessage", {
          message: "Você não pode correr do próprio pedido!",
        });
        return;
      }

      const caller = this.players.find((p) => p.id === this.trucoRequestedBy);
      if (!caller) return;

      this.broadcastMessage(
        `${player.name} correu do ${this.trucoStage || "Truco"}! ${
          caller.name
        } venceu a mão!`
      );

      this.handleHandWinner(caller, 1);

      this.isTrucoActive = false;
      this.trucoRequestedBy = null;
      this.pendingValue = null;
      this.trucoStage = null;
      this.updateAll();
    }
  }

  resetGame() {
    this.history = [];
    this.round = 1;
    this.hands = {};
    this.playedCards = [];
    this.currentPlayer = this.players[0].id;
    this.currentHandValue = 1;
    this.trucoStage = 0;
    this.trucoRequestedBy = null;
    this.isTrucoActive = false;
    this.winner = null;

    this.players.forEach((p) => {
      p.score = 0;
    });

    this.roundWins = {
      [this.players[0].id]: 0,
      [this.players[1].id]: 0,
    };

    this.dealCards();
    this.updateAll();
  }
}
