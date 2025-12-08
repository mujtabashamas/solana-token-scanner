#!/bin/bash

# ============================================================================
# Local Development Server Starter
# ============================================================================
# This script starts the token-data-app server locally for testing.
# It can start with Docker (full infrastructure) or standalone (minimal).
#
# Usage:
#   ./start-local.sh          # Start with Docker (recommended)
#   ./start-local.sh --no-docker  # Start standalone (minimal dependencies)
#   ./start-local.sh --help   # Show help
# ============================================================================

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

log() {
    echo -e "${GREEN}[START]${NC} $1"
}

warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

info() {
    echo -e "${CYAN}[INFO]${NC} $1"
}

show_help() {
    echo ""
    echo "Usage: ./start-local.sh [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --no-docker    Start app standalone without Docker infrastructure"
    echo "  --docker       Start with Docker compose (default)"
    echo "  --help         Show this help message"
    echo ""
    echo "Examples:"
    echo "  ./start-local.sh              # Start with Docker (full infrastructure)"
    echo "  ./start-local.sh --no-docker  # Start standalone (uses remote services)"
    echo ""
    echo "After starting, run tests with:"
    echo "  npm run test:scanner:e2e      # Full scanner flow test"
    echo "  npm run test:scanner:ws       # Interactive scanner test"
    echo "  npm run test:ws               # General WebSocket test"
    echo ""
}

check_env() {
    if [ ! -f .env ]; then
        error ".env file not found!"
        echo "Create one from .env.example:"
        echo "  cp .env.example .env"
        exit 1
    fi
    log ".env file found ✓"
}

check_node_modules() {
    if [ ! -d node_modules ]; then
        warn "node_modules not found, installing dependencies..."
        npm install
    fi
    log "Dependencies installed ✓"
}

start_docker() {
    log "Starting Docker infrastructure..."
    
    # Check if Docker is running
    if ! docker info > /dev/null 2>&1; then
        error "Docker is not running! Please start Docker Desktop."
        exit 1
    fi
    
    # Start docker compose
    docker compose up -d
    
    log "Waiting for services to be ready..."
    sleep 5
    
    # Check if services are up
    if docker compose ps | grep -q "Up"; then
        log "Docker services started ✓"
    else
        error "Failed to start Docker services"
        docker compose logs --tail=20
        exit 1
    fi
}

start_standalone() {
    warn "Starting in standalone mode..."
    warn "This requires remote PostgreSQL, Redis, and NATS to be accessible"
    echo ""
    
    # Check critical env vars for remote services
    if grep -q "localhost" .env; then
        warn "Some services point to localhost - they may not be available"
    fi
    
    # Update NATS URLs for local testing (if not already set)
    export NATS_APP_URL=${NATS_APP_URL:-"nats://localhost:4222"}
    export NATS_WORKER_URL=${NATS_WORKER_URL:-"nats://localhost:4223"}
}

start_server() {
    log "Starting token-data-app server..."
    echo ""
    info "Server will be available at:"
    info "  HTTP:      http://localhost:3000"
    info "  WebSocket: ws://localhost:3000/ws"
    info "  Health:    http://localhost:3000/health"
    echo ""
    info "Press Ctrl+C to stop the server"
    echo ""
    
    npm start
}

# ============================================================================
# Main
# ============================================================================

cd "$(dirname "$0")"

case "${1:-}" in
    --help|-h)
        show_help
        exit 0
        ;;
    --no-docker)
        check_env
        check_node_modules
        start_standalone
        start_server
        ;;
    --docker|"")
        check_env
        check_node_modules
        start_docker
        start_server
        ;;
    *)
        error "Unknown option: $1"
        show_help
        exit 1
        ;;
esac
