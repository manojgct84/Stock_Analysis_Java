
import yfinance as yf
import pandas as pd
import json

def test_fetch(symbol):
    print(f"Fetching data for {symbol}...")
    ticker = yf.Ticker(symbol)
    
    print("Info keys:", list(ticker.info.keys())[:5])
    
    print("\nFinancials:")
    if ticker.financials.empty:
        print("Financials is empty!")
    else:
        print(ticker.financials.head())
        
    print("\nBalance Sheet:")
    if ticker.balance_sheet.empty:
        print("Balance Sheet is empty!")
    else:
        print(ticker.balance_sheet.head())

if __name__ == "__main__":
    test_fetch("RELIANCE.NS")
