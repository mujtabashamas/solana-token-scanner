// highlight.js
const CONFIG = require('../config');
const { H } = require('@highlight-run/node');

H.init({
  projectID: '4d7y4q0d',
  serviceName: CONFIG.APP.NAME,
  environment: CONFIG.ENV,
});

module.exports = H;
