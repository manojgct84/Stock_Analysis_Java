# Stocron by RTR - Docker Image
FROM python:3.11-slim

# Set working directory
WORKDIR /app

# Set environment variables
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Install system dependencies
# git is needed for some pip installs
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    git \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements first (for better caching)
# Install torch first (heavy download) to leverage caching and avoid OOM during dependency resolution
RUN pip install --no-cache-dir torch>=2.0.0 --index-url https://download.pytorch.org/whl/cpu

# Install specific heavy compilers/dependencies with low parallelism to prevent OOM
RUN pip install --no-cache-dir cmake scikit-build

# Install requirements
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Install llama-cpp-python with GPU support if x86_64
# We use the pre-built wheel for CUDA 12.1 on Linux x86_64
# On ARM64 (Mac), we install the standard wheel (CPU/Metal) with reduced parallelism to avoid OOM
RUN if [ "$(uname -m)" = "x86_64" ]; then \
        echo "Detected x86_64 (Linux/Windows). Installing llama-cpp-python with CUDA support..."; \
        pip install --no-cache-dir llama-cpp-python \
        --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cu121; \
    else \
        echo "Detected ARM64 (Mac/Other). Installing standard llama-cpp-python (CPU)..."; \
        # Limit compilation threads to 1 to prevent OOM on standard Podman VMs (2GB RAM)
        CMAKE_BUILD_PARALLEL_LEVEL=1 pip install --no-cache-dir llama-cpp-python; \
    fi

# Set LD_LIBRARY_PATH to include torch's nvidia libs (for x86_64)
# This allows llama-cpp-python to find cuBLAS etc. without system CUDA
# These paths exist only if torch installed the nvidia wheels (which it does on x86_64 Linux)
ENV LD_LIBRARY_PATH=$LD_LIBRARY_PATH:/usr/local/lib/python3.11/site-packages/nvidia/cublas/lib:/usr/local/lib/python3.11/site-packages/nvidia/cudnn/lib

# Optional: do not fail build if this install fails
RUN pip install --no-cache-dir jugaad-data --no-deps || true

# Copy application code
COPY . .

# Create data directories
RUN mkdir -p data/cache/prices data/cache/financials data/cache/metadata data/db models

# Expose ML service port
EXPOSE 8000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl --fail http://localhost:8000/health || exit 1

# Default command runs ML service
CMD ["python", "ml-service/ml_service.py"]
