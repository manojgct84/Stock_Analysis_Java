#!/bin/bash
echo "Installing ML dependencies..."

# Install standard requirements
pip install -r requirements.txt

# Install llama-cpp-python with Metal support (Apple Silicon)
echo "Installing llama-cpp-python with Metal support..."
CMAKE_ARGS="-DLLAMA_METAL=on" pip install llama-cpp-python --force-reinstall --no-cache-dir

echo "ML setup complete."
