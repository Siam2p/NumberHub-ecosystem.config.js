const MockSmsProvider = require('./MockSmsProvider');
const config = require('../config');

let currentProvider = null;

const getProvider = () => {
  if (!currentProvider) {
    switch (config.smsProvider.toLowerCase()) {
      case 'mock':
      default:
        currentProvider = new MockSmsProvider();
        break;
    }
  }
  return currentProvider;
};

module.exports = {
  getProvider,
  MockSmsProvider,
};
