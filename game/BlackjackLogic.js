export class BlackjackGame {
  constructor(players, io) {
    this.io = io;
    this.players = players;
    this.dealer = { id: "dealer", name: "Mesa" };
    this.deck = this.generateDeck();
    this.hands = {};
    this.scores = {};
    this.turnIndex = 0;
    this.finished = false;
    this.winners = [];
    this.ties = [];
    this.stage = "playing"; // playing | dealerTurn | finished

    this.dealInitialCards();
    this.players.forEach((p) => (p.hasFinished = false));
  }

  generateDeck() {
    const suits = ["clubs", "hearts", "spades", "diamonds"];
    const values = [2, 3, 4, 5, 6, 7, 8, 9, 10, "J", "Q", "K", "A"];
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

  dealInitialCards() {
    this.players.forEach((p) => {
      this.hands[p.id] = [this.deck.pop(), this.deck.pop()];
    });
    this.hands[this.dealer.id] = [this.deck.pop(), this.deck.pop()];
    this.updateScores();
  }

  calculateHandValue(hand) {
    let total = 0;
    let aces = 0;

    hand.forEach((card) => {
      if (["K", "Q", "J"].includes(card.rank)) total += 10;
      else if (card.rank === "A") {
        total += 11;
        aces += 1;
      } else total += card.rank;
    });

    while (total > 21 && aces > 0) {
      total -= 10;
      aces -= 1;
    }

    return total;
  }

  updateScores() {
    [...this.players, this.dealer].forEach((p) => {
      this.scores[p.id] = this.calculateHandValue(this.hands[p.id]);
    });
  }

  broadcastMessage(message) {
    this.io.emit("gameMessage", { message });
  }

  hit(playerId) {
    if (this.finished || this.stage !== "playing") return;

    const player = this.players.find((p) => p.id === playerId);
    if (!player || player.hasFinished) return;

    this.hands[playerId].push(this.deck.pop());
    this.updateScores();

    const score = this.scores[playerId];

    if (score > 21) {
      player.hasFinished = true;
      this.updateAll();
      this.broadcastMessage(`${player.name} estourou com ${score}!`);
    }

    this.updateAll();

    this.checkIfAllPlayersDone();
  }

  stand(playerId) {
    if (this.finished || this.stage !== "playing") return;

    const player = this.players.find((p) => p.id === playerId);
    if (!player || player.hasFinished) return;

    player.hasFinished = true;
    this.broadcastMessage(
      `${player.name} parou com ${this.scores[playerId]} pontos.`
    );

    this.checkIfAllPlayersDone();
    this.updateAll();
  }

  checkIfAllPlayersDone() {
    const allPlayersDone = this.players.every(
      (p) => p.hasFinished || this.scores[p.id] >= 21
    );

    if (allPlayersDone && this.stage === "playing") {
      this.stage = "dealerTurn";
      this.dealerPlay();
    }
  }

  dealerPlay() {
    // Revela as cartas do dealer
    this.dealer.reveal = true;
    this.stage = "dealerTurn";

    this.updateScores();

    let dealerScore = this.scores[this.dealer.id];

    // Dealer compra até atingir 17 ou mais
    while (dealerScore < 17) {
      this.hands[this.dealer.id].push(this.deck.pop());
      dealerScore = this.calculateHandValue(this.hands[this.dealer.id]);
    }

    this.updateScores();

    this.updateAll();

    if (dealerScore > 21) {
      this.broadcastMessage(`Dealer estourou com ${dealerScore}! 💥`);
    } else {
      this.broadcastMessage(`Dealer terminou com ${dealerScore} pontos.`);
    }

    setTimeout(() => {
      this.endRound();
    }, 800);
  }

  endRound() {
  this.updateScores();
  const dealerScore = this.scores[this.dealer.id];
  const winners = [];
  const ties = [];

  this.players.forEach((p) => {
    const ps = this.scores[p.id];

    if (ps > 21) return; // jogador estourou

    if (dealerScore > 21) {
      winners.push(p.name); // dealer estourou, todos os jogadores ganham
    } else if (ps > dealerScore) {
      winners.push(p.name);
    } else if (ps === dealerScore) {
      ties.push(p.name);
    }
  });

  if (winners.length === 0 && ties.length === 0 && dealerScore <= 21) {
    this.broadcastMessage("Dealer venceu!");
  } else if (winners.length > 0) {
    this.broadcastMessage(`${winners.join(", ")} venceu!`);
  } else if (ties.length > 0) {
    this.broadcastMessage(`Empate entre ${ties.join(", ")} e o dealer!`);
  }

  this.winners = winners;
  this.ties = ties;
  this.finished = true;
  this.stage = "finished";
  this.updateAll();
}

  getMaskedState(forPlayerId) {
    const dealerHand = this.hands[this.dealer.id];
    const dealerScore =
      this.dealer.reveal || this.stage === "finished"
        ? this.scores[this.dealer.id]
        : "?";

    const returnObject = {
      mode: "blackjack",
      stage: this.stage,
      finished: this.finished,
      winners: this.winners,
      ties: this.ties,
      dealer: {
        reveal: this.dealer.reveal,
        hand:
          this.dealer.reveal || this.stage === "finished"
            ? dealerHand
            : [dealerHand[0], { back: true }],

        score: dealerScore,
        
      },
      players: this.players.map((p, i) => ({
        id: p.id,
        name: p.name,
        hand: this.hands[p.id],
        score: this.scores[p.id],
        hasFinished: p.hasFinished,
        isTurn: i === this.turnIndex,
        isHost: p.isHost ?? false,
      })),
    };

    return returnObject;
  }

  updateAll() {
    this.players.forEach((p) => {
      p.socket.emit("gameUpdate", this.getMaskedState(p.id));
    });
  }

  resetGame() {
    this.deck = this.generateDeck();
    this.generateDeck();

    // Limpa estados
    this.finished = false;
    this.stage = "playing";
    this.winners = [];

    this.hands = {};
    this.scores = {};
    this.players.forEach((p) => {
      this.hands[p.id] = [];
      this.scores[p.id] = 0;
      p.hasFinished = false;
    });

    this.dealer = { id: "dealer", name: "Mesa", hand: [] };
    this.hands[this.dealer.id] = [];
    this.scores[this.dealer.id] = 0;

    this.dealInitialCards();

    this.updateAll();
  }
}
