import yfinance as yf
import pandas as pd
import os

def generate_data(symbol="RELIANCE.NS", period="2y"):
    print(f"Fetching data for {symbol}...")
    try:
        data = yf.download(symbol, period=period, progress=False)
        if data.empty:
            print(f"No data found for {symbol}")
            return False
        
        # Save to CSV
        filename = "custom_model_data.csv"
        # Reset index to make Date a column
        data.reset_index(inplace=True)
        data.to_csv(filename, index=False)
        
        print(f"Successfully saved {len(data)} rows to {filename}")
        return True
    except Exception as e:
        print(f"Error fetching data: {e}")
        return False

if __name__ == "__main__":
    generate_data()
