#!/bin/bash

# Stocron Podman Setup Script (Direct Mode)
# usage: ./podman-setup.sh {start|stop|restart|logs|setup|build}

CONTAINER_NAME="stocron-by-rtr"
IMAGE_NAME="stocron-image"

check_podman() {
    if ! command -v podman &> /dev/null; then
        echo "Error: Podman is not installed."
        exit 1
    fi
}

build() {
    echo "Building Stocron image (this may take time)..."
    # Using --format docker to ensure compatibility if needed, though default oci is fine usually.
    podman build -t $IMAGE_NAME .
    if [ $? -ne 0 ]; then
        echo "Build failed. Please check the error messages above."
        echo "Tip: Ensure you have enough memory allocated to Podman (at least 4GB recommended)."
        exit 1
    fi
}

start() {
    check_podman
    
    # Check if container exists
    if podman ps -a --format "{{.Names}}" | grep -q "^$CONTAINER_NAME$"; then
        echo "Container $CONTAINER_NAME already exists."
        if podman ps --format "{{.Names}}" | grep -q "^$CONTAINER_NAME$"; then
            echo "Container is already running."
            echo "ML service: http://localhost:8000"
            return
        else
            echo "Starting existing container..."
            podman start $CONTAINER_NAME
            echo "ML service: http://localhost:8000"
            return
        fi
    fi

    # Build if image doesn't exist
    if ! podman image exists $IMAGE_NAME; then
        build
    fi

    echo "Starting new container..."
    podman run -d \
      --name $CONTAINER_NAME \
      -p 8000:8000 \
      -v "$(pwd)/data:/app/data:Z" \
      -v "$(pwd)/config:/app/config:Z" \
      -v "$(pwd)/models:/app/models:Z" \
      -v "$(pwd)/ml-service:/app/ml-service:Z" \
      -v "$(pwd)/src:/app/src:Z" \
      --userns=keep-id \
      --restart unless-stopped \
      $IMAGE_NAME

    if [ $? -eq 0 ]; then
        echo "Container started successfully!"
        echo "ML service available at: http://localhost:8000"
    else
        echo "Failed to start container."
    fi
}

stop() {
    echo "Stopping Stocron..."
    podman stop $CONTAINER_NAME
}

remove() {
    stop
    echo "Removing container..."
    podman rm $CONTAINER_NAME
}

logs() {
    podman logs -f $CONTAINER_NAME
}

setup_models() {
    echo "Downloading Stock Data..."
    podman exec -it $CONTAINER_NAME python 2-download_all_stocks.py --with-financials
}

case "$1" in
    start)
        start
        ;;
    stop)
        stop
        ;;
    restart)
        stop
        start
        ;;
    rebuild)
        remove
        build
        start
        ;;
    build)
        build
        ;;
    rm)
        remove
        ;;
    logs)
        logs
        ;;
    setup)
        setup_models
        ;;
    *)
        echo "Usage: $0 {start|stop|restart|rebuild|logs|setup}"
        exit 1
esac
