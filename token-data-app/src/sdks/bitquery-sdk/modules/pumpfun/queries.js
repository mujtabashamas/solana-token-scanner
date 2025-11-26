const SUBSCRIPTION_QUERIES = {
  PUMPFUN_NEW_TOKENS: `
    subscription {
      Solana {
        TokenSupplyUpdates(
          where: {Instruction: {Program: {Address: {is: "11111111111111111111111111111111"}, Method: {is: "create"}}}}
        ) {
          Block{
            Time
          }
          Transaction{
            Signer
          }
          TokenSupplyUpdate {
            Amount
            Currency {
              Symbol
              ProgramAddress
              PrimarySaleHappened
              Native
              Name
              MintAddress
              MetadataAddress
              Key
              IsMutable
              Fungible
              EditionNonce
              Decimals
              Wrapped
              VerifiedCollection
              Uri
              UpdateAuthority
              TokenStandard
            }
            PostBalance
          }
        }
      }
    }
  `,
  // Query for tokens with high bonding curve progress
  PUMPFUN_HIGH_BONDING_CURVE: `
    subscription {
      Solana {
        DEXPools(
          where: {
            Pool: {
              Base: { PostAmount: { gt: "806900000", lt: "11246555000" } }
              Dex: {
                ProgramAddress: {
                  is: "11111111111111111111111111111111"
                }
              }
              Market: {
                QuoteCurrency: {
                  MintAddress: { is: "11111111111111111111111111111111" }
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
              QuoteCurrency {
                MintAddress
                Name
                Symbol
              }
            }
            Dex {
              ProtocolName
              ProtocolFamily
            }
            Base {
              PostAmount
            }
            Quote {
              PostAmount
              PriceInUSD
              PostAmountInUSD
            }
          }
        }
      }
    }
  `,
  // Query for latest pool liquidity status
  PUMPFUN_POOL_STATUS: `
    subscription {
      Solana {
        DEXPools(
          where: {
            Pool: {
              Market: {
                BaseCurrency: {
                  MintAddress: {
                    is: "11111111111111111111111111111111"
                  }
                }
              }
              Dex: {
                ProgramAddress: {
                  is: "11111111111111111111111111111111"
                }
              }
            }
          }
          orderBy: { descending: Block_Slot }
          limit: { count: 1 }
        ) {
          Pool {
            Market {
              MarketAddress
              BaseCurrency {
                MintAddress
                Symbol
                Name
              }
              QuoteCurrency {
                MintAddress
                Symbol
                Name
              }
            }
            Dex {
              ProtocolFamily
              ProtocolName
            }
            Quote {
              PostAmount
              PriceInUSD
              PostAmountInUSD
            }
            Base {
              PostAmount
            }
          }
        }
      }
    }
  `,
  // Query for tracking Raydium migrations
  PUMPFUN_RAYDIUM_MIGRATION: `
    subscription {
      Solana {
        TokenTransfers(
          where: {
            Currency: {
              MintAddress: {
                in: ["11111111111111111111111111111111"]
              }
            }
            Receiver: {
              Program: {
                ProgramAddress: {
                  is: "11111111111111111111111111111111" # Raydium program
                }
              }
            }
          }
        ) {
          Block {
            Timestamp
          }
          Transaction {
            TransactionId
            Signer
          }
          Amount
          Receiver {
            Address
          }
          Sender {
            Address
          }
        }
      }
    }
  `
};

const API_QUERIES = {
  // Gets detailed trading statistics for a token including volumes, trader counts, and price data
  // Variables needed:
  // - token: String (token mint address)
  // - side_token: String (paired token mint address, usually SOL)
  // - pair_address: String (market address)
  // - time_5min_ago: DateTime (ISO timestamp for 5min metrics)
  // - time_1h_ago: DateTime (ISO timestamp for 1h metrics)
  TOKEN_STATS: `
    query TokenStats($token: String!, $side_token: String!, $pair_address: String!, $time_5min_ago: DateTime!, $time_1h_ago: DateTime!) {
      Solana(dataset: realtime) {
        DEXTradeByTokens(
          where: {
            Transaction: {Result: {Success: true}},
            Trade: {
              Currency: {MintAddress: {is: $token}},
              Side: {Currency: {MintAddress: {is: $side_token}}},
              Market: {MarketAddress: {is: $pair_address}}
            },
            Block: {Time: {since: $time_1h_ago}}
          }
        ) {
          Trade {
            Currency { Name, MintAddress, Symbol }
            start: PriceInUSD(minimum: Block_Time)
            min5: PriceInUSD(minimum: Block_Time, if: {Block: {Time: {after: $time_5min_ago}}})
            end: PriceInUSD(maximum: Block_Time)
            Dex { ProtocolName, ProtocolFamily, ProgramAddress }
            Market { MarketAddress }
            Side { Currency { Symbol, Name, MintAddress } }
          }
          makers: count(distinct: Transaction_Signer)
          makers_5min: count(distinct: Transaction_Signer, if: {Block: {Time: {after: $time_5min_ago}}})
          buyers: count(distinct: Transaction_Signer, if: {Trade: {Side: {Type: {is: buy}}}})
          buyers_5min: count(distinct: Transaction_Signer, if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_5min_ago}}})
          sellers: count(distinct: Transaction_Signer, if: {Trade: {Side: {Type: {is: sell}}}})
          sellers_5min: count(distinct: Transaction_Signer, if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_5min_ago}}})
          trades: count
          trades_5min: count(if: {Block: {Time: {after: $time_5min_ago}}})
          traded_volume: sum(of: Trade_Side_AmountInUSD)
          traded_volume_5min: sum(of: Trade_Side_AmountInUSD, if: {Block: {Time: {after: $time_5min_ago}}})
          buy_volume: sum(of: Trade_Side_AmountInUSD, if: {Trade: {Side: {Type: {is: buy}}}})
          buy_volume_5min: sum(of: Trade_Side_AmountInUSD, if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_5min_ago}}})
          sell_volume: sum(of: Trade_Side_AmountInUSD, if: {Trade: {Side: {Type: {is: sell}}}})
          sell_volume_5min: sum(of: Trade_Side_AmountInUSD, if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_5min_ago}}})
          buys: count(if: {Trade: {Side: {Type: {is: buy}}}})
          buys_5min: count(if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_5min_ago}}})
          sells: count(if: {Trade: {Side: {Type: {is: sell}}}})
          sells_5min: count(if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_5min_ago}}})
        }
      }
    }
  `,

  // Retrieves key metrics including market cap, liquidity, and trading volume
  // Variables needed:
  // - token: String (token mint address)
  // - side: String (paired token mint address, usually USDC)
  // - time_1h_ago: DateTime (ISO timestamp)
  TOKEN_METRICS: `
    query TokenMetrics($time_1h_ago: DateTime, $token: String, $side: String) {
      Solana {
        volume: DEXTradeByTokens(
          where: {
            Trade: {
              Currency: { MintAddress: { is: $token } }
              Side: { Currency: { MintAddress: { is: $side } } }
            }
            Block: { Time: { since: $time_1h_ago } }
          }
        ) {
          sum(of: Trade_Side_AmountInUSD)
        }
        liquidity: DEXPools(
          where: {
            Pool: {
              Market: {
                BaseCurrency: { MintAddress: { is: $token } }
                QuoteCurrency: { MintAddress: { is: $side } }
              }
            }
            Block: { Time: { till: $time_1h_ago } }
          }
          limit: { count: 1 }
          orderBy: { descending: Block_Time }
        ) {
          Pool { Base { PostAmountInUSD } }
        }
        marketcap: TokenSupplyUpdates(
          where: {
            TokenSupplyUpdate: { Currency: { MintAddress: { is: $token } } }
            Block: { Time: { till: $time_1h_ago } }
          }
          limitBy: { by: TokenSupplyUpdate_Currency_MintAddress, count: 1 }
          orderBy: { descending: Block_Time }
        ) {
          TokenSupplyUpdate {
            PostBalanceInUSD
            Currency { Name, MintAddress, Symbol }
          }
        }
      }
    }
  `,

  // Gets token creation details including timestamp and creator
  // No variables needed - modify token address in query
  TOKEN_CREATION: `
    query TokenCreation($tokenMint: String!) {
      Solana(network: solana) {
        Instructions(
          where: {
            Instruction: {
              Accounts: {includes: {Address: {is: $tokenMint}}},
              Program: {Name: {is: "pump"}, Method: {is: "create"}}
            }
          }
        ) {
          Block { Time }
          Transaction {
            Signer
            Signature
          }
          Instruction {
            Accounts { Address }
          }
        }
      }
    }
  `,

  // Retrieves OHLC (Open, High, Low, Close) data for a token
  // Variables needed:
  // - tokenMint: String (token mint address)
  // - interval: Int (time interval in minutes)
  // - limit: Int (number of candles to return)
  TOKEN_OHLC: `
    query TokenOHLC($tokenMint: String!, $interval: Int!, $limit: Int!) {
      Solana {
        DEXTradeByTokens(
          limit: { count: $limit }
          orderBy: { descendingByField: "Block_Timefield" }
          where: {
            Trade: {
              Currency: { MintAddress: { is: $tokenMint } }
              Dex: { ProgramAddress: { is: "11111111111111111111111111111111" } }
              PriceAsymmetry: { lt: 0.1 }
            }
          }
        ) {
          Block {
            Timefield: Time(interval: { in: minutes, count: $interval })
          }
          volume: sum(of: Trade_Amount)
          Trade {
            high: Price(maximum: Trade_Price)
            low: Price(minimum: Trade_Price)
            open: Price(minimum: Block_Slot)
            close: Price(maximum: Block_Slot)
          }
          count
        }
      }
    }
  `,

  // Gets top token holders for a specific token
  // Variables needed:
  // - tokenMint: String (token mint address)
  // - limit: Int (number of holders to return)
  TOP_HOLDERS: `
    query TopHolders($tokenMint: String!, $limit: Int!) {
      Solana(dataset: realtime) {
        BalanceUpdates(
          limit: { count: $limit }
          orderBy: { descendingByField: "BalanceUpdate_Holding_maximum" }
          where: {
            BalanceUpdate: { Currency: { MintAddress: { is: $tokenMint } } }
            Transaction: { Result: { Success: true } }
          }
        ) {
          BalanceUpdate {
            Currency { Name, MintAddress, Symbol }
            Account { Address }
            Holding: PostBalance(maximum: Block_Slot)
          }
        }
      }
    }
  `,

  // Gets developer's token holdings
  // Variables needed:
  // - devAddress: String (developer's wallet address)
  // - tokenMint: String (token mint address)
  DEV_HOLDINGS: `
    query DevHoldings($devAddress: String!, $tokenMint: String!) {
      Solana {
        BalanceUpdates(
          where: {
            BalanceUpdate: {
              Account: { Owner: { is: $devAddress } },
              Currency: { MintAddress: { is: $tokenMint } }
            }
          }
        ) {
          BalanceUpdate {
            balance: PostBalance(maximum: Block_Slot)
          }
        }
      }
    }
  `,

  // Checks holdings for a list of buyers to see if they're still holding, sold, or bought more
  // Variables needed:
  // - owners: [String] (array of buyer addresses)
  // - tokenMint: String (token mint address)
  BUYER_HOLDINGS: `
    query BuyerHoldings($owners: [String!]!, $tokenMint: String!) {
      Solana {
        BalanceUpdates(
          where: {
            BalanceUpdate: {
              Account: {
                Token: {
                  Owner: { in: $owners }
                }
              }
              Currency: {
                MintAddress: { is: $tokenMint }
              }
            }
          }
        ) {
          BalanceUpdate {
            Account {
              Token {
                Owner
              }
            }
            balance: PostBalance(maximum: Block_Slot)
          }
        }
      }
    }
  `,

  // Gets top traders for a specific token
  // Variables needed:
  // - tokenMint: String (token mint address)
  // - limit: Int (number of traders to return)
  TOP_TRADERS: `
    query TopTraders($tokenMint: String!, $limit: Int!) {
      Solana {
        DEXTradeByTokens(
          orderBy: { descendingByField: "volumeUsd" }
          limit: { count: $limit }
          where: {
            Trade: { Currency: { MintAddress: { is: $tokenMint } } },
            Transaction: { Result: { Success: true } }
          }
        ) {
          Trade {
            Account { Owner }
            Side {
              Account { Address }
              Type
            }
          }
          bought: sum(of: Trade_Amount, if: {Trade: {Side: {Type: {is: buy}}}})
          sold: sum(of: Trade_Amount, if: {Trade: {Side: {Type: {is: sell}}}})
          volume: sum(of: Trade_Amount)
          volumeUsd: sum(of: Trade_Side_AmountInUSD)
        }
      }
    }
  `,

  // Gets all tokens created by a specific address
  // Variables needed:
  // - creatorAddress: String (creator's wallet address)
  CREATOR_TOKENS: `
    query CreatorTokens($creatorAddress: String!) {
      Solana {
        TokenSupplyUpdates(
          where: {
            Transaction: {
              Result: { Success: true },
              Signer: { is: $creatorAddress }
            },
            Instruction: {
              Program: {
                Address: { is: "11111111111111111111111111111111" },
                Method: { is: "create" }
              }
            }
          }
        ) {
          Block { Time }
          TokenSupplyUpdate {
            Amount
            Currency {
              Uri, UpdateAuthority, Symbol, Name,
              MintAddress, MetadataAddress,
              Fungible, Decimals
            }
            PostBalance
          }
          Transaction {
            Signature
            Signer
          }
        }
      }
    }
  `,

  // Gets token holder balances for a list of addresses
  // Variables needed:
  // - owners: [String] (array of wallet addresses)
  // - tokenMint: String (token mint address)
  HOLDER_BALANCES: `
    query HolderBalances($owners: [String!]!, $tokenMint: String!) {
      Solana {
        BalanceUpdates(
          where: {
            BalanceUpdate: {
              Account: {
                Token: {
                  Owner: { in: $owners }
                }
              }
              Currency: {
                MintAddress: { is: $tokenMint }
              }
            }
          }
        ) {
          BalanceUpdate {
            Account {
              Token {
                Owner
              }
            }
            balance: PostBalance(maximum: Block_Slot)
          }
        }
      }
    }
  `,

  // Gets first and last price for price change calculation
  // Variables needed:
  // - fromTime: DateTime (start time for price change calculation)
  TOKEN_PRICE_CHANGE: `
    query PumpFunRecentTrades($fromTime: DateTime!) {
      Solana {
        DEXTradeByTokens(
          limit: {count: 100}
          orderBy: {descendingByField: "Trade_lastPrice_maximum"}
          where: {
            Block: {Time: {since: $fromTime}},
            Trade: {
              Currency: {Native: false},
              Dex: {ProtocolName: {is: "pump"}}
            }, 
            Transaction: {Result: {Success: true}}
          }
        ) {
          Trade {
            Market {
              MarketAddress
            }
            Currency {
              Symbol
              Name
              MintAddress
            }
            lastPrice: Price(maximum: Block_Slot)
            prePrice: Price(minimum: Block_Slot)
          }
        }
      }
    }
  `,

  GET_TRADED_PAIRS: `
    query GetTradedPairs($tokenMint: String!) {
    Solana {
      DEXTradeByTokens(
        where: {Trade: {Currency: {MintAddress: {is: $tokenMint}}}}
      ) {
        count
        Trade {
          Market {
            MarketAddress
          }
          Dex{
            ProgramAddress
            ProtocolName
            ProtocolFamily
          }
          Currency {
            MintAddress
            Symbol
            }
          }
        }
      }
    }
  `,
  GET_TOKEN_PRICE: `
  query MyQuery($tokenMint: String!) {
  Solana {
    DEXTradeByTokens(
      orderBy: {descending: Block_Time}
      limit: {count: 10}
      where: {Trade: {Dex: {ProgramAddress: {is: "11111111111111111111111111111111"}}, Currency: {MintAddress: {is: $tokenMint}}}, Transaction: {Result: {Success: true}}}
    ) {
      Block {
        Time
      }
      Trade {
        Currency {
          MintAddress
          Name
          Symbol
        }
        Dex {
          ProtocolName
          ProtocolFamily
          ProgramAddress
        }
        Side {
          Currency {
            MintAddress
            Symbol
            Name
          }
        }
        Price
        PriceInUSD
      }
      Transaction {
          Signature
        }
      }
    }
  }
  `,
  GET_TRADE_VOLUMES: `
  query MyQuery($tokenMint: String!, $pair_address: String!, $time_now: DateTime!, $time_5min_ago: DateTime!, $time_1h_ago: DateTime!) {
  Solana(dataset: realtime) {
    DEXTradeByTokens(
      where: {Transaction: {Result: {Success: true}},Trade: {Currency: {MintAddress: {is: $tokenMint}}, Market: {MarketAddress: {is: $pair_address}}}, Block: {Time: {since: $time_1h_ago}}}
    ) {
      Trade {
        Currency {
          Name
          MintAddress
          Symbol
        }
        start: PriceInUSD(minimum: Block_Time)
        min5: PriceInUSD(
          minimum: Block_Time
          if: {Block: {Time: {after: $time_5min_ago}}}
        )
        minNow: PriceInUSD(
          minimum: Block_Time
          if: {Block: {Time: {after: $time_now}}}
        )
        end: PriceInUSD(maximum: Block_Time)
        Dex {
          ProtocolName
          ProtocolFamily
          ProgramAddress
        }
        Market {
          MarketAddress
        }
        Side {
          Currency {
            Symbol
            Name
            MintAddress
          }
        }
      }
      makers: count(distinct: Transaction_Signer)
      makers_5min: count(
        distinct: Transaction_Signer
        if: {Block: {Time: {after: $time_5min_ago}}}
      )
      makers_now: count(
        distinct: Transaction_Signer
        if: {Block: {Time: {after: $time_now}}}
      )
      buyers: count(
        distinct: Transaction_Signer
        if: {Trade: {Side: {Type: {is: buy}}}}
      )
      buyers_5min: count(
        distinct: Transaction_Signer
        if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_5min_ago}}}
      )
      buyers_now: count(
        distinct: Transaction_Signer
        if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_now}}}
      )
      sellers: count(
        distinct: Transaction_Signer
        if: {Trade: {Side: {Type: {is: sell}}}}
      )
      sellers_5min: count(
        distinct: Transaction_Signer
        if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_5min_ago}}}
        )
      sellers_now: count(
        distinct: Transaction_Signer
        if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_now}}}
      )
      trades: count
      trades_5min: count(if: {Block: {Time: {after: $time_5min_ago}}})
      trades_now: count(if: {Block: {Time: {after: $time_now}}})
      traded_volume: sum(of: Trade_Side_AmountInUSD)
      traded_volume_5min: sum(
        of: Trade_Side_AmountInUSD
        if: {Block: {Time: {after: $time_5min_ago}}}
      )
      traded_volume_now: sum(
        of: Trade_Side_AmountInUSD
        if: {Block: {Time: {after: $time_now}}}
      )
      buy_volume: sum(
        of: Trade_Side_AmountInUSD
        if: {Trade: {Side: {Type: {is: buy}}}}
      )
      buy_volume_5min: sum(
        of: Trade_Side_AmountInUSD
        if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_5min_ago}}}
      )
      buy_volume_now: sum(
        of: Trade_Side_AmountInUSD
        if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_now}}}
      )
      sell_volume: sum(
        of: Trade_Side_AmountInUSD
        if: {Trade: {Side: {Type: {is: sell}}}}
      )
      sell_volume_5min: sum(
        of: Trade_Side_AmountInUSD
        if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_5min_ago}}}
      )
      sell_volume_now: sum(
        of: Trade_Side_AmountInUSD
        if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_now}}}
      )
      buys: count(if: {Trade: {Side: {Type: {is: buy}}}})
      buys_5min: count(
        if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_5min_ago}}}
      )
      buys_now: count(
        if: {Trade: {Side: {Type: {is: buy}}}, Block: {Time: {after: $time_now}}}
      )
      sells: count(if: {Trade: {Side: {Type: {is: sell}}}})
      sells_5min: count(
        if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_5min_ago}}}
      )
      sells_now: count(
        if: {Trade: {Side: {Type: {is: sell}}}, Block: {Time: {after: $time_now}}}
      )
    }
  }
}
`,
  GET_TOKEN_LIQUIDITY: `
  query PumpFunRecentTrades($from: DateTime, $pools: [String!] ) {
  Solana {
    BalanceUpdates(
      where: { 
        Block: {
          Time: {
            since: $from
          }
        }
        
       BalanceUpdate: {
        Account: {
          Token: {
            Owner: {
              in: $pools
            }
          }
        },
        Currency: {
          Native: false
        }
      }
        
      }
    ) {
    		BalanceUpdate {
          Account {
            Token {
              Owner
            }
            Address
          }
          
          Currency {
            MintAddress
            Native
          }
          PostBalance(maximum: Block_Slot)
          
        }
      }
  }
}

`
};

const NEW_API_QUERIES = {
  PUMPFUN_CREATOR: `
  query TOKEN_CREATOR($tokenAddress: String) {
      Solana {
          TokenSupplyUpdates(
              where: {
                  Instruction: {
                      Program: {
                          Address: { is: "11111111111111111111111111111111" }
                          Method: { is: "create" }
                      }
                  }
                  TokenSupplyUpdate: {
                      Currency: {
                          MintAddress: { is: $tokenAddress }
                      }
                  }
              }
          ){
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
                      PrimarySaleHappened
                      Native
                      Name
                      MintAddress
                      MetadataAddress
                      Key
                      IsMutable
                      Fungible
                      EditionNonce
                      Decimals
                      Wrapped
                      VerifiedCollection
                      Uri
                      UpdateAuthority
                      TokenStandard
                  }
                  PostBalance
              }
          }
      }
  }
`,
  DEV_HOLDINGS: `
  query DevHoldings ($dev: String, $token:String){
      Solana {
          BalanceUpdates(
              where: {BalanceUpdate: {Account: {Owner: {is: $dev}}, Currency: {MintAddress: {is: $token}}}}
          ){
              BalanceUpdate{
                  balance:PostBalance(maximum:Block_Slot)
              }
          }
      }
  }
`,
  EARLY_BUYERS: `
  query EarlyBuyers ($token:String){
      Solana {
          DEXTrades(
              where: {
                  Trade: {
                      Buy: {
                          Currency: {
                              MintAddress: {
                                  is: $token
                              }
                          }
                      }
                  }
              }
              limit: { count: 100 }
              orderBy: { ascending: Block_Time }
          ) {
              Trade {
                  Buy {
                      Amount
                      Account {
                          Token {
                              Owner
                          }
                      }
                  }
              }
          }
      }
  }
`,
  EARLY_BUYERS_STATUS: `
  query EarlyBuyersStatus ($token: String, $walletAddresses: [String!]!) {
      Solana {
          BalanceUpdates(
              where: {
                  BalanceUpdate: {
                      Account: {
                          Token: {
                              Owner: {
                                  in: $walletAddresses
                              }
                          }
                      }, 
                      Currency: {
                          MintAddress: {
                              is: $token
                          }
                      }
                  }
              }
          ) {
              BalanceUpdate {
                  Account {
                      Token {
                          Owner
                      }
                  }
                  balance: PostBalance(maximum: Block_Slot)
              }
          }
      }
  }
`
}

module.exports = {
  SUBSCRIPTION_QUERIES,
  API_QUERIES,
  NEW_API_QUERIES
}; 