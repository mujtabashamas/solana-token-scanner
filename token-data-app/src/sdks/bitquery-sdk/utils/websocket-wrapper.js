const CONFIG = require('../config');
const { WebSocket } = require('ws');

class BitqueryWebSocket {
  constructor() {
    this.subscriptions = new Map();
    this.connection = null;
  }

  connect() {
    // console.log(CONFIG.BITQUERY_ACCESS_TOKEN);
    this.connection = new WebSocket(
      `wss://streaming.bitquery.io/eap?token=${CONFIG.BITQUERY_ACCESS_TOKEN}`,
      ["graphql-ws"]
    );

    this.connection.on("open", () => {
      // console.log("Connected to Bitquery");
      const initMessage = JSON.stringify({ type: "connection_init" });
      this.connection.send(initMessage);
    });

    this.connection.on("message", (data) => this.handleMessage(data));

    this.connection.on("close", () => {
      console.warn("Bitquery Connection Closed");
      // Attempt to reconnect after a delay
      setTimeout(() => {
        // console.log("Attempting to reconnect...");
        this.connect();
      }, 5000);
    });

    this.connection.on("error", (error) => {
      console.error("Bitquery Connection Error:", error);
    });

    return this.connection;
  }

  handleMessage(data) {
    try {
      const response = JSON.parse(data);
      switch (response.type) {
        case "connection_ack":
          // console.log("Bitquery connection acknowledged");
          // Start all pending subscriptions
          this.subscriptions.forEach((sub, id) => this.startSubscription(sub, id));
          break;

        case "data":
          const subId = response.id;
          const callback = this.subscriptions.get(subId)?.callback;
          if (callback) {
            callback(response.payload.data);
          }
          break;

        case "ka":
          // Keep-alive message, no action needed
          break;

        case "error":
          // console.log(response)
          console.error("Bitquery Error:", response.payload.errors);
          break;
      }
    } catch (error) {
      console.error('Bitquery Message Processing Error:', error);
    }
  }

  subscribe(id, query, callback) {
    if (!id) {
      console.error('Subscription ID is required');
      return;
    }

    // console.log(`Setting up subscription for ${id}`);
    this.subscriptions.set(id, { query, callback });

    if (this.connection?.readyState === WebSocket.OPEN) {
      this.startSubscription({ query, callback }, id);
    }
  }

  startSubscription(subscription, id) {
    if (!id) {
      console.error('Subscription ID is required for startSubscription');
      return;
    }

    const subscriptionMessage = JSON.stringify({
      type: "start",
      id,
      payload: { query: subscription.query }
    });

    this.connection.send(subscriptionMessage);
    // console.log(`Subscription ${id} started`);
  }

  unsubscribe(id) {
    if (!id) {
      console.error('Subscription ID is required for unsubscribe');
      return;
    }

    if (this.connection?.readyState === WebSocket.OPEN) {
      const stopMessage = JSON.stringify({ type: "stop", id });
      this.connection.send(stopMessage);
      this.subscriptions.delete(id);
      // console.log(`Subscription ${id} stopped`);
    }
  }

  disconnect() {
    if (this.connection?.readyState === WebSocket.OPEN) {
      this.subscriptions.forEach((_, id) => this.unsubscribe(id));
      this.connection.close();
    }
  }
}

module.exports = BitqueryWebSocket; 