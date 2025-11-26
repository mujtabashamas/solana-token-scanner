const QUERIES = {
  // Track new Whirlpool pools created on Orca
  ORCA_NEW_POOLS: `
    subscription {
      Solana {
        Instructions(
          where: {
            Instruction: {
              Program: {
                Method: { is: "initializePool" }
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
            Program {
              Method
              Arguments {
                Name
                Value {
                  ... on Solana_ABI_Address_Value_Arg {
                    address
                  }
                }
              }
            }
            Accounts {
              Address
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