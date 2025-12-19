# Token Scanner Frontend Integration Specification

## Overview

This document provides comprehensive specifications for integrating the Token Scanner service with frontend applications. The Token Scanner provides real-time token analysis including bundle detection, holder analytics, whale tracking, KOL detection, and more through WebSocket connections.

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [WebSocket Connection](#websocket-connection)
3. [Message Types](#message-types)
4. [Data Structures](#data-structures)
5. [Integration Patterns](#integration-patterns)
6. [State Management](#state-management)
7. [Error Handling](#error-handling)
8. [Performance Considerations](#performance-considerations)
9. [UI/UX Recommendations](#uiux-recommendations)

---

## Architecture Overview

### System Flow

The Token Scanner operates on an event-driven architecture where frontend clients connect via WebSocket and receive real-time updates about token analysis progress and results.

**Connection Flow:**

1. Client establishes WebSocket connection
2. Client subscribes to specific token address
3. Server automatically initiates scan (if first subscriber)
4. Server broadcasts scan status and module progress to all subscribers
5. Client receives real-time updates as each analysis module completes
6. Client displays progressive results to user

**Key Characteristics:**

- **Automatic Scanning**: Scan starts automatically when first client subscribes
- **Progressive Updates**: Modules complete independently and broadcast results immediately
- **Shared Results**: Multiple clients watching same token receive same updates
- **Reactive Re-scanning**: System automatically re-scans when token data changes
- **Persistent Storage**: Scan results stored in database for instant retrieval

---

## WebSocket Connection

### Connection Details

**Endpoint:** `ws://your-domain.com/ws` or `wss://your-domain.com/ws`

**Protocol:** Standard WebSocket (RFC 6455)

**Connection Lifecycle:**

- **Open**: Connection established, server sends connection confirmation
- **Active**: Client can send subscription requests and receive updates
- **Ping/Pong**: Keep-alive mechanism (30-second intervals recommended)
- **Close**: Graceful disconnection, server cleans up subscriptions

### Connection States

**CONNECTING**: Initial connection attempt in progress

**OPEN**: Connection established and ready for communication

**CLOSING**: Connection termination initiated

**CLOSED**: Connection terminated, reconnection may be needed

### Reconnection Strategy

**Recommended Approach:**

- Exponential backoff starting at 1 second
- Maximum backoff of 30 seconds
- Maximum retry attempts: unlimited (with user notification)
- Immediate reconnection on network recovery
- Restore previous subscriptions after reconnection

---

## Message Types

### Client → Server Messages

#### 1. Subscribe to Token

**Purpose:** Subscribe to token analysis updates and trigger scan if needed

**Message Structure:**

- Type: `subscribe`
- Required Fields: `tokenAddress`, `userId` (optional)
- Effect: Triggers scan if first subscriber, adds client to broadcast list

**Expected Response:**

- Immediate: `subscribed` confirmation
- If scanning: `scanStatus` with status "scanning"
- If completed: `scanStatus` with status "completed" and full results
- If failed: `scanStatus` with status "failed" and error details

#### 2. Unsubscribe from Token

**Purpose:** Stop receiving updates for a specific token

**Message Structure:**

- Type: `unsubscribe`
- Required Fields: `tokenAddress`
- Effect: Removes client from broadcast list for that token

**Expected Response:**

- Confirmation: `unsubscribed` message

#### 3. Ping

**Purpose:** Keep connection alive and check server responsiveness

**Message Structure:**

- Type: `ping`
- Optional Fields: `timestamp`

**Expected Response:**

- `pong` message with matching timestamp

### Server → Client Messages

#### 1. Connection Confirmation

**Type:** `connection`

**When Sent:** Immediately after WebSocket connection established

**Purpose:** Confirm successful connection and provide client identifier

**Fields:**

- `type`: "connection"
- `message`: Connection confirmation text
- `service`: Service name ("token-scanner")
- `clientId`: Unique client identifier

#### 2. Subscription Confirmation

**Type:** `subscribed`

**When Sent:** After successful subscription to a token

**Purpose:** Confirm subscription and indicate initial scan status

**Fields:**

- `type`: "subscribed"
- `tokenAddress`: Token mint address
- `message`: Confirmation message

#### 3. Scan Status Update

**Type:** `scanStatus`

**When Sent:**

- When scan starts (status: "scanning")
- When scan completes (status: "completed")
- When scan fails (status: "failed")
- When already scanned token is subscribed (status: "already_scanned")

**Purpose:** Inform clients about overall scan lifecycle

**Fields:**

- `type`: "scanStatus"
- `tokenAddress`: Token mint address
- `status`: One of: "pending", "scanning", "completed", "failed", "already_scanned"
- `scanResults`: Complete scan results object (when status is "completed")
- `scanData`: Database record metadata (when available)
- `error`: Error message (when status is "failed")
- `message`: Human-readable status message
- `timestamp`: Unix timestamp in milliseconds

**Status Meanings:**

- **pending**: Scan queued but not started
- **scanning**: Scan in progress, modules executing
- **completed**: All modules finished successfully
- **failed**: Scan encountered fatal error
- **already_scanned**: Token was previously scanned, returning cached results

#### 4. Scan Progress (Module Completion)

**Type:** `scanProgress`

**When Sent:** Each time an individual analysis module completes

**Purpose:** Provide progressive feedback as modules complete independently

**Fields:**

- `type`: "scanProgress"
- `tokenAddress`: Token mint address
- `module`: Module name (e.g., "bundle-checker", "top-holders")
- `resultKey`: Database field name for this module's data
- `duration`: Module execution time in milliseconds
- `success`: Boolean indicating if module completed successfully
- `error`: Error message if module failed
- `data`: Actual module result data (if successful)
- `timestamp`: Unix timestamp in milliseconds

**Module Names:**

- `bundle-checker`: Bundle/sniper/insider detection
- `top-holders`: Top holder analysis with PnL
- `early-buyers`: Early buyer detection and tracking
- `fresh-wallets`: Fresh wallet identification
- `whale-wallets`: Whale wallet tracking
- `kol-wallets`: KOL wallet detection
- `tracked-wallets`: User-tracked wallet monitoring
- `dev-history`: Developer token history
- `similar-tokens`: Similar token detection

#### 5. Error Message

**Type:** `error`

**When Sent:** When client request fails or validation error occurs

**Purpose:** Inform client of request errors

**Fields:**

- `type`: "error"
- `message`: Error description
- `code`: Optional error code
- `context`: Optional additional context

---

## Data Structures

### Scan Results Object

Complete scan results returned in `scanStatus` message when status is "completed".

**Structure:**

```
{
  bundle_data: Object | null,
  tracked_wallets: Object | null,
  kol_wallets: Object | null,
  whale_wallets: Object | null,
  fresh_wallets: Object | null,
  top_holder_wallets: Object | null,
  early_buyer_wallets: Object | null,
  dev_tokens_history: Object | null,
  similar_tokens: Object | null
}
```

### Module Data Structures

#### Bundle Data

**Field:** `bundle_data`

**Purpose:** Detect coordinated buying patterns, snipers, and insider activity

**Structure:**

- `is_bundle`: Boolean indicating if bundle activity detected
- `bundle_wallets`: Array of wallet addresses involved in bundle
- `bundle_transactions`: Array of coordinated transactions
- `sniper_wallets`: Array of identified sniper wallets
- `insider_activity`: Object with insider trading indicators
- `risk_score`: Numeric risk score (0-100)
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Show risk score prominently with color coding (red/yellow/green)
- List bundle wallets with transaction counts
- Display timeline of coordinated buys
- Highlight sniper activity with warnings

#### Top Holder Wallets

**Field:** `top_holder_wallets`

**Purpose:** Analyze top token holders with profit/loss calculations

**Structure:**

- `holders`: Array of holder objects
  - `wallet_address`: Holder wallet address
  - `balance`: Current token balance
  - `percentage`: Percentage of total supply
  - `value_usd`: USD value of holdings
  - `pnl`: Profit/loss object
    - `realized`: Realized profit/loss
    - `unrealized`: Unrealized profit/loss
    - `percentage`: PnL percentage
  - `first_buy`: Timestamp of first purchase
  - `last_activity`: Timestamp of last transaction
- `analytics`: Summary analytics
  - `total_holders`: Total number of holders
  - `top_10_concentration`: Percentage held by top 10
  - `top_20_concentration`: Percentage held by top 20
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Show holders in table with sortable columns
- Color-code PnL (green for profit, red for loss)
- Display concentration metrics with visual indicators
- Highlight whale holders (>1% supply)

#### Early Buyer Wallets

**Field:** `early_buyer_wallets`

**Purpose:** Identify and track early buyers and their current status

**Structure:**

- `buyers`: Array of early buyer objects
  - `wallet_address`: Buyer wallet address
  - `buy_timestamp`: Time of purchase
  - `buy_price`: Price at purchase
  - `amount_bought`: Token amount purchased
  - `current_status`: "holding", "sold", "partial_sold"
  - `pnl`: Profit/loss calculation
  - `sell_timestamp`: Time of sale (if sold)
- `analytics`: Summary analytics
  - `total_early_buyers`: Count of early buyers
  - `still_holding`: Count still holding
  - `fully_sold`: Count that sold completely
  - `average_hold_time`: Average holding duration
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Timeline visualization of early buyer activity
- Status indicators (holding/sold/partial)
- PnL summary for early buyers
- Hold time distribution chart

#### Fresh Wallet Data

**Field:** `fresh_wallets`

**Purpose:** Detect newly created wallets holding the token

**Structure:**

- `fresh_wallets`: Array of fresh wallet objects
  - `wallet_address`: Wallet address
  - `creation_date`: Wallet creation timestamp
  - `age_days`: Wallet age in days
  - `balance`: Current token balance
  - `percentage`: Percentage of supply held
  - `transaction_count`: Total transactions
- `analytics`: Summary analytics
  - `total_fresh_wallets`: Count of fresh wallets
  - `fresh_wallet_percentage`: % of supply held by fresh wallets
  - `suspicious_count`: Count of suspicious fresh wallets
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Warning indicator if high fresh wallet concentration
- List fresh wallets with age and holdings
- Visual timeline of wallet creation dates
- Risk assessment based on fresh wallet activity

#### Whale Wallet Data

**Field:** `whale_wallets`

**Purpose:** Track large holders and their activity

**Structure:**

- `whales`: Array of whale wallet objects
  - `wallet_address`: Whale wallet address
  - `balance`: Current token balance
  - `percentage`: Percentage of supply held
  - `value_usd`: USD value of holdings
  - `recent_activity`: Recent transaction summary
  - `risk_level`: "low", "medium", "high"
- `analytics`: Summary analytics
  - `total_whales`: Count of whale wallets
  - `whale_concentration`: % of supply held by whales
  - `active_whales`: Count of recently active whales
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Prominent display of whale concentration
- Alert system for whale movements
- Whale activity timeline
- Risk indicators for whale behavior

#### KOL Wallet Data

**Field:** `kol_wallets`

**Purpose:** Detect Key Opinion Leader wallets holding the token

**Structure:**

- `kol_wallets`: Array of detected KOL wallets
  - `wallet_address`: KOL wallet address
  - `kol_name`: KOL identifier/name (if known)
  - `balance`: Current token balance
  - `percentage`: Percentage of supply held
  - `entry_price`: Price at entry
  - `pnl`: Current profit/loss
  - `influence_score`: KOL influence metric
- `analytics`: Summary analytics
  - `total_kols`: Count of KOL holders
  - `kol_concentration`: % of supply held by KOLs
  - `bullish_kols`: Count of KOLs in profit
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Highlight KOL presence prominently
- Display KOL names/identifiers
- Show KOL PnL and entry points
- Influence score visualization

#### Tracked Wallet Data

**Field:** `tracked_wallets`

**Purpose:** Monitor user-specified wallets

**Structure:**

- `tracked_wallets`: Array of tracked wallet objects
  - `wallet_address`: Tracked wallet address
  - `wallet_label`: User-provided label
  - `balance`: Current token balance
  - `percentage`: Percentage of supply held
  - `entry_price`: Price at entry (if known)
  - `pnl`: Current profit/loss
  - `last_activity`: Last transaction timestamp
- `analytics`: Summary analytics
  - `total_tracked`: Count of tracked wallets
  - `tracked_concentration`: % of supply held
  - `active_tracked`: Count of recently active
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Personalized section for tracked wallets
- Custom labels and notes
- Alert system for tracked wallet activity
- Portfolio-style PnL tracking

#### Developer Token History

**Field:** `dev_tokens_history`

**Purpose:** Analyze developer's previous token launches

**Structure:**

- `tokens`: Array of developer's previous tokens
  - `token_address`: Previous token address
  - `token_name`: Token name
  - `launch_date`: Launch timestamp
  - `current_status`: "active", "rugged", "dead"
  - `peak_mcap`: Peak market cap achieved
  - `current_mcap`: Current market cap
  - `performance`: Performance metrics
- `analytics`: Developer analytics
  - `total_launches`: Total tokens launched
  - `success_rate`: Percentage of successful launches
  - `rug_count`: Number of rugs/scams
  - `average_lifespan`: Average token lifespan
  - `reputation_score`: Developer reputation (0-100)
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Developer reputation score prominently displayed
- Timeline of previous launches
- Success/failure indicators
- Warning system for poor track record

#### Similar Tokens

**Field:** `similar_tokens`

**Purpose:** Find tokens with similar characteristics

**Structure:**

- `similar_tokens`: Array of similar token objects
  - `token_address`: Similar token address
  - `token_name`: Token name
  - `similarity_score`: Similarity metric (0-100)
  - `matching_attributes`: Array of matching characteristics
  - `current_mcap`: Current market cap
  - `performance`: Performance metrics
- `analytics`: Similarity analytics
  - `total_similar`: Count of similar tokens
  - `average_performance`: Average performance of similar tokens
  - `best_performer`: Best performing similar token
- `analyzed_at`: Timestamp of analysis

**UI Display Recommendations:**

- Comparison table with current token
- Similarity score visualization
- Performance benchmarking
- Link to similar token pages

---

## Integration Patterns

### Pattern 1: Single Token Page

**Use Case:** Dedicated page for individual token analysis

**Implementation Strategy:**

1. Establish WebSocket connection on page mount
2. Subscribe to token immediately
3. Display loading state while scanning
4. Show progressive module results as they arrive
5. Display complete results when scan finishes
6. Maintain connection for real-time updates
7. Unsubscribe and disconnect on page unmount

**State Management:**

- Connection state (connecting, connected, disconnected)
- Subscription state (subscribing, subscribed, unsubscribed)
- Scan status (pending, scanning, completed, failed)
- Module completion tracking (9 modules)
- Module data storage (as each completes)
- Error state

**UI Flow:**

1. Show skeleton loaders for all modules
2. Replace with actual data as modules complete
3. Show completion checkmarks for finished modules
4. Display progress indicator (e.g., "6/9 modules complete")
5. Handle errors gracefully with retry options

### Pattern 2: Token List/Explorer

**Use Case:** Multiple tokens displayed in list or grid

**Implementation Strategy:**

1. Establish single WebSocket connection for entire page
2. Subscribe to tokens as they enter viewport (lazy loading)
3. Display cached results immediately if available
4. Show scanning indicator for tokens being analyzed
5. Update list items as scan results arrive
6. Unsubscribe from tokens as they leave viewport
7. Maintain connection across navigation

**State Management:**

- Single connection for all tokens
- Map of token addresses to scan states
- Subscription tracking per token
- Viewport tracking for lazy subscription
- Cache management for completed scans

**UI Flow:**

1. Show basic token info immediately
2. Add "Analyzing..." badge for scanning tokens
3. Display key metrics as they become available
4. Update badges/indicators when analysis completes
5. Cache results for instant display on revisit

### Pattern 3: Dashboard/Portfolio

**Use Case:** User dashboard showing multiple tracked tokens

**Implementation Strategy:**

1. Establish persistent WebSocket connection
2. Subscribe to all user's tracked tokens on load
3. Display real-time updates for all subscribed tokens
4. Handle reactive re-scans automatically
5. Maintain subscriptions across tab switches
6. Batch subscription requests for efficiency

**State Management:**

- Persistent connection with reconnection logic
- Map of all tracked tokens and their states
- Aggregated analytics across all tokens
- Alert tracking for important events
- Historical data caching

**UI Flow:**

1. Load cached data immediately for instant display
2. Show real-time update indicators
3. Highlight tokens with new scan results
4. Display alerts for significant changes
5. Provide detailed drill-down on click

### Pattern 4: Real-Time Alerts

**Use Case:** Background monitoring with notifications

**Implementation Strategy:**

1. Establish background WebSocket connection
2. Subscribe to tokens with alert rules
3. Monitor scan results for alert conditions
4. Trigger notifications when conditions met
5. Maintain connection even when app backgrounded
6. Implement efficient reconnection strategy

**State Management:**

- Background connection management
- Alert rule definitions per token
- Notification queue and delivery
- Connection health monitoring
- Battery-efficient polling when backgrounded

**UI Flow:**

1. Silent background monitoring
2. Push notifications for alerts
3. In-app notification center
4. Alert history and management
5. Quick actions from notifications

---

## State Management

### Recommended State Structure

**Connection State:**

- `status`: "disconnected" | "connecting" | "connected" | "reconnecting"
- `error`: Error object or null
- `reconnectAttempts`: Number of reconnection attempts
- `lastConnected`: Timestamp of last successful connection

**Token Subscription State:**

- `tokenAddress`: Token mint address
- `subscribed`: Boolean
- `scanStatus`: "pending" | "scanning" | "completed" | "failed"
- `modules`: Map of module names to completion states
- `scanResults`: Complete scan results object
- `lastUpdate`: Timestamp of last update
- `error`: Error message if scan failed

**Module State:**

- `name`: Module identifier
- `status`: "pending" | "running" | "completed" | "failed"
- `progress`: Percentage (if available)
- `data`: Module result data
- `duration`: Execution time in milliseconds
- `error`: Error message if failed

### State Update Patterns

**Optimistic Updates:**

- Immediately update UI when sending subscription
- Show loading states before server confirmation
- Revert on error with user notification

**Progressive Enhancement:**

- Display data as it arrives, don't wait for completion
- Update UI incrementally as modules complete
- Maintain smooth user experience during updates

**Error Recovery:**

- Store error state separately from data
- Allow retry without losing existing data
- Provide clear error messages and recovery actions

**Cache Strategy:**

- Cache completed scan results locally
- Display cached data immediately on page load
- Refresh in background when stale
- Invalidate cache on reactive re-scan

---

## Error Handling

### Connection Errors

**Network Failure:**

- Display connection lost indicator
- Attempt automatic reconnection with backoff
- Notify user of connection status
- Preserve unsent subscriptions for retry

**Authentication Failure:**

- Redirect to login if required
- Display authentication error message
- Clear invalid credentials
- Provide re-authentication flow

**Server Unavailable:**

- Display service unavailable message
- Attempt reconnection with longer intervals
- Provide status page link
- Notify user when service restored

### Scan Errors

**Token Not Found:**

- Display clear "token not found" message
- Verify token address format
- Suggest address correction
- Provide search functionality

**Scan Timeout:**

- Display timeout message with duration
- Offer manual retry option
- Show partial results if available
- Explain timeout reasons

**Module Failure:**

- Display which modules failed
- Show successful module results
- Offer retry for failed modules only
- Explain failure reasons when known

**Rate Limiting:**

- Display rate limit message
- Show cooldown timer
- Queue requests for automatic retry
- Upgrade prompt if applicable

### Data Errors

**Invalid Data Format:**

- Log error for debugging
- Display fallback UI
- Attempt data recovery
- Report issue to backend

**Missing Required Fields:**

- Use default values where appropriate
- Display partial data with warnings
- Log missing fields
- Graceful degradation

---

## Performance Considerations

### Connection Management

**Single Connection:**

- Use one WebSocket connection per application instance
- Multiplex all token subscriptions over single connection
- Avoid creating multiple connections
- Implement connection pooling if needed

**Reconnection Strategy:**

- Exponential backoff: 1s, 2s, 4s, 8s, 16s, 30s (max)
- Reset backoff on successful connection
- Limit total reconnection attempts per session
- User notification after multiple failures

**Keep-Alive:**

- Send ping every 30 seconds
- Expect pong within 5 seconds
- Reconnect if pong not received
- Server-side timeout at 120 seconds

### Subscription Management

**Lazy Loading:**

- Subscribe to tokens only when visible
- Unsubscribe when out of viewport
- Use intersection observer for viewport detection
- Batch subscription/unsubscription requests

**Subscription Limits:**

- Limit concurrent subscriptions (recommended: 10-20)
- Prioritize visible tokens
- Queue additional subscriptions
- Unsubscribe oldest when limit reached

**Memory Management:**

- Clear old scan results from memory
- Implement LRU cache for scan data
- Limit stored history per token
- Periodic memory cleanup

### Data Handling

**Message Processing:**

- Process messages asynchronously
- Batch UI updates to avoid thrashing
- Debounce rapid updates
- Use requestAnimationFrame for smooth updates

**Data Storage:**

- Store large datasets in IndexedDB
- Keep active data in memory
- Implement pagination for large lists
- Compress stored data if needed

**Rendering Optimization:**

- Virtualize long lists
- Lazy load module data
- Memoize expensive computations
- Use React.memo or similar for components

---

## UI/UX Recommendations

### Loading States

**Initial Connection:**

- Show connecting indicator
- Display connection status
- Provide cancel option
- Timeout after 10 seconds

**Subscription Loading:**

- Show subscribing indicator
- Display token being subscribed
- Quick transition to scanning state
- Handle instant completion gracefully

**Scanning Progress:**

- Display overall progress (X/9 modules)
- Show which modules are complete
- Indicate current module running
- Estimated time remaining (optional)

**Module Loading:**

- Skeleton loaders for each module
- Progressive reveal as data arrives
- Smooth transitions
- Avoid layout shifts

### Visual Feedback

**Connection Status:**

- Connected: Green indicator, subtle
- Disconnected: Red indicator, prominent
- Reconnecting: Yellow indicator with animation
- Error: Red with error icon

**Scan Status:**

- Pending: Gray with clock icon
- Scanning: Blue with spinner
- Completed: Green with checkmark
- Failed: Red with error icon

**Module Progress:**

- Pending: Gray outline
- Running: Blue with progress bar
- Completed: Green with checkmark
- Failed: Red with retry button

**Real-Time Updates:**

- Subtle highlight on new data
- Fade-in animation for new content
- Badge for unread updates
- Timestamp of last update

### Error Display

**Connection Errors:**

- Toast notification for temporary issues
- Banner for persistent problems
- Modal for critical failures
- Inline message with retry button

**Scan Errors:**

- Inline error message in module section
- Retry button for failed modules
- Explanation of error cause
- Link to support if needed

**Data Errors:**

- Fallback content when data missing
- Warning icon with tooltip
- Partial data display when possible
- Contact support option

### Interactive Elements

**Retry Actions:**

- Retry button for failed scans
- Refresh button for stale data
- Force rescan option (advanced)
- Clear cache and rescan

**Filtering/Sorting:**

- Filter modules by status
- Sort holders by various metrics
- Search within results
- Export data options

**Details/Expansion:**

- Expandable sections for detailed data
- Modal for full module results
- Drill-down navigation
- Related data linking

**Notifications:**

- Toast for non-critical updates
- Badge for new scan results
- Alert for important findings
- Settings for notification preferences

### Accessibility

**Screen Readers:**

- Announce connection status changes
- Describe scan progress
- Label all interactive elements
- Provide text alternatives for icons

**Keyboard Navigation:**

- Tab through all interactive elements
- Enter/Space to activate buttons
- Escape to close modals
- Arrow keys for list navigation

**Visual Accessibility:**

- High contrast mode support
- Color-blind friendly indicators
- Sufficient text size
- Clear focus indicators

**Reduced Motion:**

- Respect prefers-reduced-motion
- Disable animations when requested
- Instant transitions instead
- Static progress indicators

---

## Best Practices Summary

### Connection Management

1. Use single WebSocket connection per app instance
2. Implement robust reconnection with exponential backoff
3. Send keep-alive pings every 30 seconds
4. Handle connection errors gracefully with user feedback
5. Restore subscriptions after reconnection

### Subscription Strategy

1. Subscribe only to visible tokens (lazy loading)
2. Limit concurrent subscriptions (10-20 recommended)
3. Unsubscribe when tokens leave viewport
4. Batch subscription requests for efficiency
5. Cache results for instant display

### State Management

1. Separate connection state from data state
2. Track module completion independently
3. Implement optimistic updates for better UX
4. Cache scan results locally
5. Handle partial data gracefully

### Error Handling

1. Display clear, actionable error messages
2. Provide retry mechanisms for failures
3. Log errors for debugging
4. Implement fallback UI for missing data
5. Notify users of connection issues

### Performance

1. Virtualize long lists of tokens
2. Debounce rapid UI updates
3. Use IndexedDB for large datasets
4. Implement progressive data loading
5. Optimize re-renders with memoization

### User Experience

1. Show progressive scan results as they arrive
2. Provide clear loading states for all operations
3. Display real-time connection status
4. Implement smooth transitions and animations
5. Ensure accessibility for all users

---

## Appendix

### Module Execution Order

Modules execute in parallel with no guaranteed order. Frontend should handle modules completing in any sequence.

**Typical Completion Times:**

- Bundle Checker: 2-5 seconds
- Top Holders: 3-7 seconds
- Early Buyers: 4-8 seconds
- Fresh Wallets: 2-4 seconds
- Whale Wallets: 2-4 seconds
- KOL Wallets: 1-3 seconds (depends on list size)
- Tracked Wallets: 1-3 seconds (depends on list size)
- Dev History: 5-10 seconds
- Similar Tokens: 3-6 seconds

**Total Scan Time:** Typically 10-15 seconds for all modules

### Rate Limits

**WebSocket Connections:**

- Maximum 1 connection per user
- Maximum 20 concurrent subscriptions per connection
- Maximum 50 messages per minute per connection

**Scan Requests:**

- Automatic scan on first subscription (no limit)
- Manual force rescan: 1 per token per 30 seconds
- Batch scan: Maximum 10 tokens per request

### Data Freshness

**Scan Results:**

- Cache TTL: 5 minutes (configurable)
- Reactive re-scan triggers: holder changes, transaction updates
- Manual refresh available
- Stale indicator after TTL expires

**Real-Time Updates:**

- Token data updates: Every 1-5 seconds (varies by activity)
- Holder data updates: Every 30 seconds
- Transaction updates: Real-time as they occur
- Price updates: Every 1-2 seconds

### Browser Support

**Minimum Requirements:**

- WebSocket API support (all modern browsers)
- ES6+ JavaScript support
- IndexedDB support (for caching)
- Local Storage support

**Recommended:**

- Chrome 90+, Firefox 88+, Safari 14+, Edge 90+
- Mobile: iOS 14+, Android 8+
- WebSocket compression support
- Service Worker support (for background updates)

---

## Support and Resources

### Documentation

- API Reference: See TOKEN_DATA_APP_SPECIFICATION.md
- WebSocket Protocol: See CHART_API_INTEGRATION.md
- Backend Integration: See TOKEN_SCANNER_INTEGRATION.md

### Testing

- Test Script: `npm run test:scanner:progress`
- WebSocket Tester: Available in test directory
- Mock Data: Available for development

### Troubleshooting

- Connection issues: Check firewall and proxy settings
- Slow scans: Verify API rate limits not exceeded
- Missing data: Check module-specific error messages
- Memory issues: Reduce concurrent subscriptions

---

_Last Updated: December 2024_
_Version: 1.0.0_
