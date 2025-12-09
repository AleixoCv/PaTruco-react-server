export class BaseGame {
  constructor() {
    this.players = [];  // [{ id, name, score, hand: [] }]
    this.state = {};    // informações do jogo (modo, turno, mesa, etc.)
  }

  addPlayer(id, name) {
    if (this.players.length < 2) {
      this.players.push({ id, name, score: 0, hand: [] });
    }
  }

  removePlayer(id) {
    this.players = this.players.filter(p => p.id !== id);
  }

  getState() {
    return {
      players: this.players,
      state: this.state
    };
  }
}
