export type AccountStatus = "OPEN" | "CLOSED";

export interface AccountState {
  accountId: string;
  ownerName: string;
  balance: number;
  currency: string;
  status: AccountStatus;
  lastEventNumber: number;
  processedTransactionIds: Set<string>;
}

export class BankAccount {
  state: AccountState;

  constructor(initial?: Partial<AccountState>) {
    this.state = {
      accountId: initial?.accountId || "",
      ownerName: initial?.ownerName || "",
      balance: initial?.balance || 0,
      currency: initial?.currency || "USD",
      status: initial?.status || "OPEN",
      lastEventNumber: initial?.lastEventNumber || 0,
      processedTransactionIds: new Set(initial?.processedTransactionIds || []),
    };
  }

  // APPLY EVENTS (event sourcing)
  apply(event: any) {
    const { eventType, eventData, eventNumber } = event;

    switch (eventType) {
      case "AccountCreated":
        this.state.accountId = eventData.accountId;
        this.state.ownerName = eventData.ownerName;
        this.state.balance = eventData.initialBalance;
        this.state.currency = eventData.currency;
        this.state.status = "OPEN";
        break;

      case "MoneyDeposited":
        this.state.balance += eventData.amount;
        this.state.processedTransactionIds.add(eventData.transactionId);
        break;

      case "MoneyWithdrawn":
        this.state.balance -= eventData.amount;
        this.state.processedTransactionIds.add(eventData.transactionId);
        break;

      case "AccountClosed":
        this.state.status = "CLOSED";
        break;
    }

    this.state.lastEventNumber = eventNumber;
  }

  // COMMANDS

  createAccount(data: any) {
    if (this.state.accountId) {
      throw new Error("Account already exists");
    }

    return {
      eventType: "AccountCreated",
      data,
    };
  }

  deposit(data: any) {
    if (this.state.status === "CLOSED") {
      throw new Error("Account is already closed");
    }

    if (this.state.processedTransactionIds.has(data.transactionId)) {
      throw new Error("Duplicate transaction");
    }

    if (data.amount <= 0) {
      throw new Error("Invalid amount");
    }

    return {
      eventType: "MoneyDeposited",
      data,
    };
  }

  withdraw(data: any) {
    if (this.state.status === "CLOSED") {
      throw new Error("Account is closed");
    }

    if (data.amount <= 0) {
      throw new Error("Invalid amount");
    }

    if (this.state.balance < data.amount) {
      throw new Error("Insufficient funds");
    }

    if (this.state.processedTransactionIds.has(data.transactionId)) {
      throw new Error("Duplicate transaction");
    }

    return {
      eventType: "MoneyWithdrawn",
      data,
    };
  }

  close(data: any) {
    if (this.state.balance !== 0) {
      throw new Error("Balance must be zero to close account");
    }

    return {
      eventType: "AccountClosed",
      data,
    };
  }
}