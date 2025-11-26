const API_QUERIS = {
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
  API_QUERIS
}