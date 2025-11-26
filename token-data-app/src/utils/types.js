const getWalletModel = (wallet) => {
  return {
    wallet_address: wallet.wallet_address,
    name: wallet.name,
    balance_sol: parseFloat(wallet.balance_sol),
    holdings: wallet.holdings,
    is_primary: wallet.is_primary,
    is_archived: wallet.is_archived,
    last_synced: wallet.last_synced,
    created_at: wallet.created_at,
    updated_at: wallet.updated_at,
  };
};

const getUserModel = (user) => {
  return {
    userId: user.id,
    username: user.username,
    email: user.email,
    about: user.about,
    image: user.image,
    stats: user.stats,
    badges: user.badges,
    primary_wallet_created: user.primary_wallet_created,
  };
};

module.exports = {
  getWalletModel,
  getUserModel
};
