const { connect, StringCodec, ErrorCode } = require('nats');
const config = require('../config');

const sc = StringCodec();
let appConnection = null;
let workerConnection = null;

/** Establish NATS Connections */
const connectNats = async () => {
  try {
    if (!appConnection) {
      appConnection = await connect(config.NATS.APP);
      console.log(`[NATS] Connected to App: ${appConnection.getServer()}`);
    }
    if (!workerConnection) {
      workerConnection = await connect(config.NATS.WORKER);
      console.log(`[NATS] Connected to Worker: ${workerConnection.getServer()}`);
    }

    return { appConnection, workerConnection };
  } catch (err) {
    console.error('[NATS] Error connecting:', err);
    throw err;
  }
};

/** Publish Message to NATS */
const publish = async (subject, message, connectionType = 'APP') => {
  const connection = connectionType === 'APP' ? appConnection : workerConnection;
  try {
    if (!connection) throw new Error('NATS connection is not established');
    connection.publish(subject, sc.encode(JSON.stringify(message)));
  } catch (err) {
    console.error(`[NATS] Failed to publish to ${subject}:`, err);
    throw err;
  }
};

/** Subscribe to a NATS Subject */
const subscribe = async (subject, queueGroup, callback, connectionType = 'APP') => {
  const connection = connectionType === 'APP' ? appConnection : workerConnection;
  try {
    if (!connection) throw new Error('NATS connection is not established');

    const subscription = connection.subscribe(subject, { queue: queueGroup });
    console.log(`[NATS] Subscribed to ${subject} [${queueGroup}]`);

    (async () => {
      for await (const message of subscription) {
        try {
          const data = sc.decode(message.data);
          const parsedData = JSON.parse(data);

          // Handle request-reply pattern
          if (message.reply) {
            const result = await callback(parsedData);
            message.respond(sc.encode(JSON.stringify(result)));
          } else {
            callback(parsedData);
          }
        } catch (err) {
          console.error(`[NATS] Error processing message from ${subject}:`, err);
          if (message.reply) {
            message.respond(sc.encode(JSON.stringify({
              statusCode: 500,
              message: 'Internal server error',
              error: true,
            })));
          }
        }
      }
    })();
  } catch (err) {
    console.error(`[NATS] Failed to subscribe to ${subject}:`, err);
    throw err;
  }
};

/** Request-Reply Pattern */
const request = async (subject, message, timeout = 60000, connectionType = 'APP') => {
  const connection = connectionType === 'APP' ? appConnection : workerConnection;
  try {
    if (!connection) throw new Error('NATS connection is not established');

    const response = await connection.request(subject, sc.encode(JSON.stringify(message)), { timeout });
    return JSON.parse(sc.decode(response.data));
  } catch (err) {
    if (err.code === ErrorCode.Timeout) {
      console.error(`[NATS] Request to ${subject} timed out`);
    } else {
      console.error(`[NATS] Error in request to ${subject}:`, err);
    }
    throw err;
  }
};

/** Drain Connection */
const drain = async (connectionType = 'APP') => {
  const connection = connectionType === 'APP' ? appConnection : workerConnection;
  try {
    if (!connection) throw new Error('NATS connection is not established');
    await connection.drain();
  } catch (err) {
    console.error(`[NATS] Failed to drain ${connectionType} connection:`, err);
    throw err;
  }
};

// Close Connections
const closeConnections = async () => {
  try {
    if (appConnection) await appConnection.close();
    if (workerConnection) await workerConnection.close();
    console.log('[NATS] Connections closed');
  } catch (error) {
    console.error('[NATS] Error closing connections:', error);
  }
};

module.exports = {
  connectNats,
  publish,
  subscribe,
  request,
  drain,
  closeConnections,
};

