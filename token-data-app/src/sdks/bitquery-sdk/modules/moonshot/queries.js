const QUERIES = {
  // Track new token creation on Moonshot
  MOONSHOT_NEW_TOKENS: `
    subscription {
      Solana {
        TokenSupplyUpdates(
          where: {
            Instruction: {
              Program: {
                Address: {is: "11111111111111111111111111111111"}, 
                Method: {is: "tokenMint"}
              }
            }
          }
        ) {
          Block {
            Time
          }
          Transaction {
            Signer
          }
          TokenSupplyUpdate {
            Amount
            Currency {
              Symbol
              ProgramAddress
              Name
              MintAddress
              MetadataAddress
              Decimals
              Uri
              UpdateAuthority
            }
            PostBalance
          }
        }
      }
    }
  `,

  // Track liquidity pool status (similar to bonding curve)
  MOONSHOT_POOL_STATUS: `
    subscription {
      Solana {
        DEXPools(
          where: {
            Pool: {
              Base: { PostAmount: { gt: "0" } }
              Dex: {
                ProgramAddress: {
                  is: "11111111111111111111111111111111"
                }
              }
            }
            Transaction: { Result: { Success: true } }
          }
        ) {
          Pool {
            Market {
              BaseCurrency {
                MintAddress
                Name
                Symbol
              }
              MarketAddress
            }
            Base {
              PostAmount
            }
            Quote {
              PostAmount
              PriceInUSD
            }
          }
        }
      }
    }
  `,

  // Track migrations to Raydium
  MOONSHOT_RAYDIUM_MIGRATION: `
    subscription {
      Solana {
        Transfers(
          where: {
            Transfer: {
              Currency: {
                SmartContract: {
                  is: "11111111111111111111111111111111"
                }
              },
              ReceiverAddress: {
                is: "11111111111111111111111111111111"
              }
            }
          }
        ) {
          Transfer {
            Block {
              Time
            }
            Transaction {
              Hash
              Signature
            }
            TransferAmount
            ReceiverAddress
            SenderAddress
          }
        }
      }
    }
  `
};

module.exports = QUERIES;
