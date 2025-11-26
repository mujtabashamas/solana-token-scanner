const QUERIES = {
  // Track new liquidity pools created on Raydium
  RAYDIUM_NEW_POOLS: `
    subscription {
      Solana {
        Instructions(
          where: {
            Transaction: { Result: { Success: true } }
            Instruction: {
              Program: {
                Method: { is: "initialize2" }
                Address: { is: "11111111111111111111111111111111" }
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
            Accounts {
              Address
              IsWritable
              Token {
                Mint
                Owner
                ProgramId
              }
            }
            Program {
              Method
              Arguments {
                Name
                Type
                Value {
                  ... on Solana_ABI_Address_Value_Arg {
                    address
                  }
                }
              }
            }
          }
        }
      }
    }
  `
};

module.exports = QUERIES; 