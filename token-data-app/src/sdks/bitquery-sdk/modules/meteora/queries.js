const QUERIES = {
  // Track new pool creation on Meteora DLMM
  METEORA_NEW_POOLS: `
    subscription {
      Solana {
        Instructions(
          where: {
            Transaction: { Result: { Success: true } }
            Instruction: {
              Program: {
                Address: {
                  in: [
                    "11111111111111111111111111111111",  # DLMM Program
                    "11111111111111111111111111111111"   # Dynamic AMM Pools Program
                  ]
                }
              }
            }
          }
        ) {
          Block {
            Time
          }
          Transaction {
            Signature
          }
          Instruction {
            Program {
              Address
              Method
            }
            Accounts {
              Address
              IsWritable
              Token {
                Mint
                Owner
                ProgramId
              }
            }
          }
        }
      }
    }
  `
};

module.exports = QUERIES; 