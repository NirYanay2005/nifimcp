# nifi-mcp-server

MCP server for Apache NiFi 1.28.1 — gives LLMs full programmatic access to a NiFi instance via the REST API.

## Tools

### Authentication
| Tool | Description |
|------|-------------|
| `nifi_create_access_token` | Log in with username/password to get a JWT |
| `nifi_get_access_status` | Check current auth status |
| `nifi_get_current_user` | Get current user identity |
| `nifi_logout` | Invalidate the current session token |

### Flow & Process Groups
| Tool | Description |
|------|-------------|
| `nifi_get_flow` | Get all components in a process group (start here with `root`) |
| `nifi_get_process_group` | Get details and counts for a process group |
| `nifi_create_process_group` | Create a new process group |
| `nifi_update_process_group` | Rename or reposition a process group |
| `nifi_delete_process_group` | Delete a process group |
| `nifi_schedule_process_group` | Start or stop all components in a group |

### Processors
| Tool | Description |
|------|-------------|
| `nifi_list_processors` | List all processors in a process group |
| `nifi_get_processor` | Get full configuration of a processor |
| `nifi_create_processor` | Create a new processor |
| `nifi_update_processor` | Update processor config, properties, scheduling |
| `nifi_set_processor_run_status` | Start, stop, or terminate a processor |
| `nifi_delete_processor` | Delete a stopped processor |
| `nifi_get_processor_status` | Get real-time throughput and thread stats |

### Connections
| Tool | Description |
|------|-------------|
| `nifi_list_connections` | List all connections in a process group |
| `nifi_get_connection` | Get connection details and back-pressure config |
| `nifi_create_connection` | Create a connection between two components |
| `nifi_update_connection` | Update back-pressure, expiration, relationships |
| `nifi_delete_connection` | Delete an empty connection |
| `nifi_get_connection_status` | Get real-time queue depth and throughput |

### Controller Services
| Tool | Description |
|------|-------------|
| `nifi_list_controller_services` | List controller services |
| `nifi_get_controller_service` | Get controller service config and references |
| `nifi_create_controller_service` | Create a new controller service |
| `nifi_update_controller_service` | Update controller service properties |
| `nifi_set_controller_service_state` | Enable or disable a controller service |
| `nifi_delete_controller_service` | Delete a disabled controller service |

### Monitoring & System
| Tool | Description |
|------|-------------|
| `nifi_get_about` | NiFi version and build info |
| `nifi_get_flow_status` | Overall controller status and component counts |
| `nifi_get_cluster_summary` | Cluster connectivity and node counts |
| `nifi_get_bulletins` | Errors and warnings from components |
| `nifi_search` | Search all components by name, ID, type, or property |
| `nifi_list_processor_types` | Browse available processor types and bundles |
| `nifi_get_counters` | User-defined flow counters |
| `nifi_get_history` | Configuration change audit log |
| `nifi_list_reporting_tasks` | List reporting tasks |
| `nifi_list_templates` | List saved flow templates |
| `nifi_delete_template` | Delete a template |

### FlowFile Queues
| Tool | Description |
|------|-------------|
| `nifi_list_flowfiles` | Sample FlowFiles in a connection queue |
| `nifi_get_flowfile` | Get full attributes of a specific FlowFile |
| `nifi_drop_queue` | Empty a connection queue (destructive) |

### Provenance
| Tool | Description |
|------|-------------|
| `nifi_query_provenance` | Search FlowFile lineage and event history |
| `nifi_get_provenance_event` | Get full details of a provenance event |

## Configuration

All configuration is via environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `NIFI_URL` | `http://localhost:8080/nifi-api` | NiFi REST API base URL |
| `NIFI_TOKEN` | — | Pre-existing JWT bearer token |
| `NIFI_USERNAME` | — | Username for Basic auth (used if no token) |
| `NIFI_PASSWORD` | — | Password for Basic auth |
| `TRANSPORT` | `stdio` | `stdio` for CLI use, `http` for remote |
| `PORT` | `3000` | HTTP server port (when `TRANSPORT=http`) |

Authentication priority: `NIFI_TOKEN` → `NIFI_USERNAME`+`NIFI_PASSWORD` → `nifi_create_access_token` tool.

## Setup

```bash
npm install
npm run build
```

## Usage

### Claude Desktop (stdio)

```json
{
  "mcpServers": {
    "nifi": {
      "command": "node",
      "args": ["C:/Users/nirya/projects/nifimcp/dist/index.js"],
      "env": {
        "NIFI_URL": "http://localhost:8080/nifi-api",
        "NIFI_USERNAME": "admin",
        "NIFI_PASSWORD": "your-password"
      }
    }
  }
}
```

### HTTP mode

```bash
NIFI_URL=http://nifi-host:8080/nifi-api TRANSPORT=http node dist/index.js
```

Then configure your MCP client to point at `http://localhost:3000/mcp`.

### Development

```bash
NIFI_URL=http://localhost:8080/nifi-api npm run dev
```

## NiFi Version

Targets Apache NiFi **1.28.1** REST API. The API is stable across 1.x — most tools will work on 1.20+ and 1.x releases. NiFi 2.x has breaking API changes and is not supported.

## Key Concepts

**Revision versioning**: Every mutating operation (update, delete) requires the current `revisionVersion`. Get it by calling the corresponding `nifi_get_*` tool first. This is NiFi's optimistic concurrency control.

**`root` process group**: The top-level process group ID is always `root`. Use it with `nifi_get_flow` to explore the entire canvas.

**Async operations**: `nifi_list_flowfiles`, `nifi_drop_queue`, and `nifi_query_provenance` submit async requests and poll until complete (up to 30–60 seconds).
