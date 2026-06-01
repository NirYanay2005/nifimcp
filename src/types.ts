// Core NiFi revision tracking object — required for all updates
export interface Revision {
  clientId?: string;
  version: number;
  lastModifier?: string;
}

export interface Position {
  x: number;
  y: number;
}

export interface BundleCoordinate {
  group: string;
  artifact: string;
  version: string;
}

export interface Property {
  [key: string]: string | null;
}

export interface Relationship {
  name: string;
  description?: string;
  autoTerminate?: boolean;
  retry?: boolean;
}

// --- Process Group ---
export interface ProcessGroupDTO {
  id: string;
  name: string;
  comments?: string;
  position?: Position;
  parentGroupId?: string;
  runningCount?: number;
  stoppedCount?: number;
  invalidCount?: number;
  disabledCount?: number;
  activeRemotePortCount?: number;
  inactiveRemotePortCount?: number;
  inputPortCount?: number;
  outputPortCount?: number;
}

export interface ProcessGroupEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component: ProcessGroupDTO;
  status?: ProcessGroupStatusDTO;
  runningCount?: number;
  stoppedCount?: number;
  invalidCount?: number;
  disabledCount?: number;
}

export interface ProcessGroupStatusDTO {
  id: string;
  name: string;
  statsLastRefreshed?: string;
  aggregateSnapshot?: ProcessGroupStatusSnapshotDTO;
}

export interface ProcessGroupStatusSnapshotDTO {
  id: string;
  name: string;
  flowFilesIn?: number;
  bytesIn?: number;
  input?: string;
  flowFilesQueued?: number;
  bytesQueued?: number;
  queued?: string;
  queuedCount?: string;
  queuedSize?: string;
  bytesRead?: number;
  read?: string;
  bytesWritten?: number;
  written?: string;
  flowFilesOut?: number;
  bytesOut?: number;
  output?: string;
  flowFilesTransferred?: number;
  bytesTransferred?: number;
  transferred?: string;
  bytesReceived?: number;
  flowFilesReceived?: number;
  received?: string;
  bytesSent?: number;
  flowFilesSent?: number;
  sent?: string;
  activeThreadCount?: number;
  terminatedThreadCount?: number;
}

// --- Processor ---
export interface ProcessorConfigDTO {
  properties?: Property;
  schedulingPeriod?: string;
  schedulingStrategy?: string;
  executionNode?: string;
  penaltyDuration?: string;
  yieldDuration?: string;
  bulletinLevel?: string;
  runDurationMillis?: number;
  concurrentlySchedulableTaskCount?: number;
  autoTerminatedRelationships?: string[];
  comments?: string;
  customUiUrl?: string;
  lossTolerant?: boolean;
  annotationData?: string;
  defaultConcurrentTasks?: Record<string, string>;
  defaultSchedulingPeriod?: Record<string, string>;
  retryCount?: number;
  retriedRelationships?: string[];
  backoffMechanism?: string;
  maxBackoffPeriod?: string;
}

export interface ProcessorDTO {
  id: string;
  name: string;
  type: string;
  bundle?: BundleCoordinate;
  state?: "RUNNING" | "STOPPED" | "DISABLED";
  style?: Record<string, string>;
  relationships?: Relationship[];
  description?: string;
  supportsParallelProcessing?: boolean;
  supportsEventDriven?: boolean;
  supportsBatching?: boolean;
  persistsState?: boolean;
  restricted?: boolean;
  deprecated?: boolean;
  executionNodeRestricted?: boolean;
  multipleVersionsAvailable?: boolean;
  inputRequirement?: string;
  config?: ProcessorConfigDTO;
  validationErrors?: string[];
  validationStatus?: string;
  extensionMissing?: boolean;
  position?: Position;
  parentGroupId?: string;
}

export interface ProcessorEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component: ProcessorDTO;
  status?: ProcessorStatusDTO;
  operatePermissions?: Permissions;
  permissions?: Permissions;
}

export interface ProcessorStatusDTO {
  groupId?: string;
  id?: string;
  name?: string;
  type?: string;
  runStatus?: string;
  statsLastRefreshed?: string;
  aggregateSnapshot?: ProcessorStatusSnapshotDTO;
}

export interface ProcessorStatusSnapshotDTO {
  id?: string;
  groupId?: string;
  name?: string;
  type?: string;
  runStatus?: string;
  executionNode?: string;
  bytesRead?: number;
  bytesWritten?: number;
  read?: string;
  written?: string;
  flowFilesIn?: number;
  bytesIn?: number;
  input?: string;
  flowFilesOut?: number;
  bytesOut?: number;
  output?: string;
  taskCount?: number;
  tasksDurationNanos?: number;
  tasks?: string;
  tasksDuration?: string;
  activeThreadCount?: number;
  terminatedThreadCount?: number;
}

// --- Connection ---
export interface ConnectableDTO {
  id: string;
  type: "PROCESSOR" | "REMOTE_INPUT_PORT" | "REMOTE_OUTPUT_PORT" | "INPUT_PORT" | "OUTPUT_PORT" | "FUNNEL";
  groupId?: string;
  name?: string;
  running?: boolean;
  exists?: boolean;
  comments?: string;
}

export interface ConnectionDTO {
  id: string;
  name?: string;
  source: ConnectableDTO;
  destination: ConnectableDTO;
  selectedRelationships?: string[];
  availableRelationships?: string[];
  backPressureObjectThreshold?: number;
  backPressureDataSizeThreshold?: string;
  flowFileExpiration?: string;
  prioritizers?: string[];
  bends?: Position[];
  labelIndex?: number;
  getzIndex?: number;
  parentGroupId?: string;
  loadBalanceStrategy?: string;
  loadBalancePartitionAttribute?: string;
  loadBalanceCompression?: string;
  loadBalanceStatus?: string;
}

export interface ConnectionEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component: ConnectionDTO;
  status?: ConnectionStatusDTO;
}

export interface ConnectionStatusDTO {
  id?: string;
  groupId?: string;
  name?: string;
  statsLastRefreshed?: string;
  sourceId?: string;
  sourceName?: string;
  destinationId?: string;
  destinationName?: string;
  aggregateSnapshot?: ConnectionStatusSnapshotDTO;
}

export interface ConnectionStatusSnapshotDTO {
  id?: string;
  groupId?: string;
  name?: string;
  sourceId?: string;
  sourceName?: string;
  destinationId?: string;
  destinationName?: string;
  flowFileAvailability?: string;
  flowFilesIn?: number;
  bytesIn?: number;
  input?: string;
  flowFilesOut?: number;
  bytesOut?: number;
  output?: string;
  flowFilesQueued?: number;
  bytesQueued?: number;
  queued?: string;
  queuedSize?: string;
  queuedCount?: string;
  percentUseCount?: number;
  percentUseBytes?: number;
  flowFileAvailabilityCount?: number;
  predictionMillisUntilCountBackpressure?: number;
  predictionMillisUntilBytesBackpressure?: number;
  predictionIntervalMillis?: number;
  predictedMillisUntilCountBackpressure?: number;
  predictedMillisUntilBytesBackpressure?: number;
  predictedPercentCount?: number;
  predictedPercentBytes?: number;
}

// --- Controller Service ---
export interface ControllerServiceDTO {
  id: string;
  name: string;
  type: string;
  bundle?: BundleCoordinate;
  controllerServiceApis?: ControllerServiceApiDTO[];
  comments?: string;
  state?: "ENABLED" | "ENABLING" | "DISABLED" | "DISABLING";
  persistsState?: boolean;
  restricted?: boolean;
  deprecated?: boolean;
  multipleVersionsAvailable?: boolean;
  properties?: Property;
  descriptors?: Record<string, PropertyDescriptorDTO>;
  customUiUrl?: string;
  annotationData?: string;
  referencingComponents?: ControllerServiceReferencingComponentEntity[];
  validationErrors?: string[];
  validationStatus?: string;
  extensionMissing?: boolean;
  parentGroupId?: string;
}

export interface ControllerServiceApiDTO {
  type: string;
  bundle?: BundleCoordinate;
}

export interface ControllerServiceEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component: ControllerServiceDTO;
  permissions?: Permissions;
  operatePermissions?: Permissions;
}

export interface ControllerServiceReferencingComponentEntity {
  revision?: Revision;
  id?: string;
  component?: ControllerServiceReferencingComponentDTO;
}

export interface ControllerServiceReferencingComponentDTO {
  id?: string;
  name?: string;
  type?: string;
  state?: string;
  activelyScheduled?: boolean;
  validationErrors?: string[];
  referenceType?: string;
  referenceCycle?: boolean;
  referencingComponents?: ControllerServiceReferencingComponentEntity[];
}

// --- Port ---
export interface PortDTO {
  id: string;
  name: string;
  comments?: string;
  position?: Position;
  parentGroupId?: string;
  state?: "RUNNING" | "STOPPED" | "DISABLED";
  type?: "INPUT_PORT" | "OUTPUT_PORT";
  transmitting?: boolean;
  concurrentlySchedulableTaskCount?: number;
  userAccessControl?: string[];
  groupAccessControl?: string[];
  validationErrors?: string[];
  portFunction?: string;
  allowRemoteAccess?: boolean;
}

export interface PortEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component: PortDTO;
  status?: PortStatusDTO;
}

export interface PortStatusDTO {
  id?: string;
  groupId?: string;
  name?: string;
  transmitting?: boolean;
  runStatus?: string;
  statsLastRefreshed?: string;
  aggregateSnapshot?: PortStatusSnapshotDTO;
}

export interface PortStatusSnapshotDTO {
  id?: string;
  groupId?: string;
  name?: string;
  activeThreadCount?: number;
  flowFilesIn?: number;
  bytesIn?: number;
  input?: string;
  flowFilesOut?: number;
  bytesOut?: number;
  output?: string;
  runStatus?: string;
  transmitting?: boolean;
}

// --- FlowFile Queue ---
export interface FlowFileSummaryDTO {
  uuid: string;
  uri?: string;
  filename: string;
  position?: number;
  size?: number;
  queuedDuration?: number;
  lineageDuration?: number;
  penaltyExpiresIn?: number;
  clusterNodeId?: string;
  clusterNodeAddress?: string;
  penalized?: boolean;
}

export interface FlowFileDTO {
  uri?: string;
  uuid: string;
  filename: string;
  position?: number;
  size?: number;
  queuedDuration?: number;
  lineageDuration?: number;
  penaltyExpiresIn?: number;
  clusterNodeId?: string;
  clusterNodeAddress?: string;
  penalized?: boolean;
  attributes?: Record<string, string>;
  contentClaimSection?: string;
  contentClaimContainer?: string;
  contentClaimIdentifier?: string;
  contentClaimOffset?: number;
  contentClaimFileSizeBytes?: number;
  contentClaimFileSize?: string;
}

// --- Provenance ---
export interface ProvenanceRequestDTO {
  searchTerms?: Record<string, ProvenanceSearchValueDTO>;
  clusterNodeId?: string;
  startDate?: string;
  endDate?: string;
  minimumFileSize?: string;
  maximumFileSize?: string;
  maxResults?: number;
  summarize?: boolean;
  incrementalResults?: boolean;
}

export interface ProvenanceSearchValueDTO {
  value: string;
  inverse?: boolean;
}

export interface ProvenanceEventDTO {
  id?: string;
  eventId?: number;
  eventTime?: string;
  eventDuration?: number;
  lineageDuration?: number;
  eventType?: string;
  flowFileUuid?: string;
  fileSize?: string;
  fileSizeBytes?: number;
  groupId?: string;
  componentId?: string;
  componentType?: string;
  componentName?: string;
  sourceSystemFlowFileIdentifier?: string;
  attributes?: ProvenanceAttributeDTO[];
  parentUuids?: string[];
  childUuids?: string[];
  transitUri?: string;
  sourceQueueIdentifier?: string;
  contentEqual?: boolean;
  inputContentAvailable?: boolean;
  inputContentClaimSection?: string;
  inputContentClaimContainer?: string;
  inputContentClaimIdentifier?: string;
  inputContentClaimOffset?: number;
  inputContentClaimFileSize?: string;
  inputContentClaimFileSizeBytes?: number;
  outputContentAvailable?: boolean;
  outputContentClaimSection?: string;
  outputContentClaimContainer?: string;
  outputContentClaimIdentifier?: string;
  outputContentClaimOffset?: number;
  outputContentClaimFileSize?: string;
  outputContentClaimFileSizeBytes?: number;
  clusterNodeId?: string;
  clusterNodeAddress?: string;
  replayAvailable?: boolean;
  replayExplanation?: string;
  sourceConnectionIdentifier?: string;
}

export interface ProvenanceAttributeDTO {
  name?: string;
  value?: string;
  previousValue?: string;
}

// --- Permissions ---
export interface Permissions {
  canRead: boolean;
  canWrite: boolean;
}

// --- Bulletin ---
export interface BulletinDTO {
  id?: number;
  timestamp?: string;
  nodeAddress?: string;
  category?: string;
  groupId?: string;
  sourceId?: string;
  sourceName?: string;
  sourceType?: string;
  message?: string;
  level?: string;
}

export interface BulletinEntity {
  id?: number;
  canRead?: boolean;
  bulletin?: BulletinDTO;
  timestamp?: string;
  nodeAddress?: string;
}

// --- Counter ---
export interface CounterDTO {
  id: string;
  context?: string;
  name: string;
  value?: string;
  valueCount?: number;
}

export interface CounterEntity {
  counter?: CounterDTO;
}

// --- About ---
export interface AboutDTO {
  title?: string;
  version?: string;
  uri?: string;
  contentViewerUrl?: string;
  timezone?: string;
  buildTag?: string;
  buildRevision?: string;
  buildBranch?: string;
  buildTimestamp?: string;
}

// --- Property Descriptor ---
export interface PropertyDescriptorDTO {
  name?: string;
  displayName?: string;
  description?: string;
  defaultValue?: string;
  allowableValues?: AllowableValueEntity[];
  required?: boolean;
  sensitive?: boolean;
  dynamic?: boolean;
  supportsEl?: boolean;
  expressionLanguageScope?: string;
  identifiesControllerService?: string;
  identifiesControllerServiceBundle?: BundleCoordinate;
  dependencies?: PropertyDependencyDTO[];
}

export interface AllowableValueEntity {
  canRead?: boolean;
  allowableValue?: AllowableValueDTO;
}

export interface AllowableValueDTO {
  displayName?: string;
  value?: string;
  description?: string;
}

export interface PropertyDependencyDTO {
  propertyName?: string;
  dependentValues?: string[];
}

// --- Template ---
export interface TemplateDTO {
  id?: string;
  uri?: string;
  name?: string;
  description?: string;
  timestamp?: string;
  encodingVersion?: string;
  groupId?: string;
}

export interface TemplateEntity {
  id?: string;
  uri?: string;
  template?: TemplateDTO;
  permissions?: Permissions;
}

// --- Search ---
export interface SearchResultsDTO {
  processorResults?: ComponentSearchResultDTO[];
  connectionResults?: ComponentSearchResultDTO[];
  processGroupResults?: ComponentSearchResultDTO[];
  inputPortResults?: ComponentSearchResultDTO[];
  outputPortResults?: ComponentSearchResultDTO[];
  remoteProcessGroupResults?: ComponentSearchResultDTO[];
  funnelResults?: ComponentSearchResultDTO[];
  labelResults?: ComponentSearchResultDTO[];
  controllerServiceNodeResults?: ComponentSearchResultDTO[];
  parameterContextResults?: ComponentSearchResultDTO[];
  parameterResults?: ComponentSearchResultDTO[];
}

export interface ComponentSearchResultDTO {
  id?: string;
  groupId?: string;
  parentGroup?: SearchResultGroupDTO;
  versionedGroup?: SearchResultGroupDTO;
  name?: string;
  matches?: string[];
}

export interface SearchResultGroupDTO {
  id?: string;
  name?: string;
}

// --- Reporting Task ---
export interface ReportingTaskDTO {
  id: string;
  name: string;
  type: string;
  bundle?: BundleCoordinate;
  state?: "RUNNING" | "STOPPED";
  comments?: string;
  schedulingPeriod?: string;
  schedulingStrategy?: string;
  defaultSchedulingPeriod?: Record<string, string>;
  properties?: Property;
  descriptors?: Record<string, PropertyDescriptorDTO>;
  customUiUrl?: string;
  annotationData?: string;
  validationErrors?: string[];
  validationStatus?: string;
  activeThreadCount?: number;
  extensionMissing?: boolean;
  persistsState?: boolean;
  restricted?: boolean;
  deprecated?: boolean;
  multipleVersionsAvailable?: boolean;
}

export interface ReportingTaskEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component: ReportingTaskDTO;
  permissions?: Permissions;
  operatePermissions?: Permissions;
}

// --- Flow Snapshot (process group children) ---
export interface FlowDTO {
  processGroups?: ProcessGroupEntity[];
  remoteProcessGroups?: RemoteProcessGroupEntity[];
  processors?: ProcessorEntity[];
  inputPorts?: PortEntity[];
  outputPorts?: PortEntity[];
  connections?: ConnectionEntity[];
  labels?: LabelEntity[];
  funnels?: FunnelEntity[];
}

export interface ProcessGroupFlowDTO {
  id: string;
  uri?: string;
  parentGroupId?: string;
  breadcrumb?: FlowBreadcrumbEntity;
  flow?: FlowDTO;
  lastRefreshed?: string;
  parameterContext?: ParameterContextReferenceEntity;
}

export interface ProcessGroupFlowEntity {
  processGroupFlow?: ProcessGroupFlowDTO;
}

export interface FlowBreadcrumbEntity {
  id?: string;
  permissions?: Permissions;
  breadcrumb?: FlowBreadcrumbDTO;
  parentBreadcrumb?: FlowBreadcrumbEntity;
}

export interface FlowBreadcrumbDTO {
  id?: string;
  name?: string;
  versionControlInformation?: unknown;
}

export interface ParameterContextReferenceEntity {
  id?: string;
  permissions?: Permissions;
  component?: ParameterContextReferenceDTO;
}

export interface ParameterContextReferenceDTO {
  id?: string;
  name?: string;
}

export interface RemoteProcessGroupEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component?: unknown;
  status?: unknown;
}

export interface LabelEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component?: unknown;
}

export interface FunnelEntity {
  revision: Revision;
  id: string;
  uri?: string;
  component?: unknown;
}

// --- Scheduling ---
export interface ScheduleComponentsEntity {
  id: string;
  state: "RUNNING" | "STOPPED" | "ENABLED" | "DISABLED";
  components?: Record<string, RevisionDTO>;
  disconnectedNodeAcknowledged?: boolean;
}

export interface RevisionDTO {
  clientId?: string;
  version: number;
  lastModifier?: string;
}

// --- Drop Request ---
export interface DropRequestDTO {
  id?: string;
  uri?: string;
  submissionTime?: string;
  lastUpdated?: string;
  percentCompleted?: number;
  finished?: boolean;
  failureReason?: string;
  currentCount?: number;
  currentSize?: number;
  current?: string;
  originalCount?: number;
  originalSize?: number;
  original?: string;
  droppedCount?: number;
  droppedSize?: number;
  dropped?: string;
  state?: string;
}

export interface DropRequestEntity {
  dropRequest?: DropRequestDTO;
}

// --- Provenance Entity ---
export interface ProvenanceEntity {
  provenance?: ProvenanceDTO;
}

export interface ProvenanceDTO {
  id?: string;
  uri?: string;
  submissionTime?: string;
  expiration?: string;
  percentCompleted?: number;
  finished?: boolean;
  request?: ProvenanceRequestDTO;
  results?: ProvenanceResultsDTO;
}

export interface ProvenanceResultsDTO {
  provenanceEvents?: ProvenanceEventDTO[];
  total?: string;
  totalCount?: number;
  generated?: string;
  oldestEvent?: string;
  timeOffset?: number;
  errors?: string[];
}

// --- Listing Request ---
export interface ListingRequestDTO {
  id?: string;
  uri?: string;
  submissionTime?: string;
  lastUpdated?: string;
  percentCompleted?: number;
  finished?: boolean;
  failureReason?: string;
  maxResults?: number;
  state?: string;
  queueSize?: QueueSizeDTO;
  flowFileSummaries?: FlowFileSummaryDTO[];
  sourceRunning?: boolean;
  destinationRunning?: boolean;
}

export interface ListingRequestEntity {
  listingRequest?: ListingRequestDTO;
}

export interface QueueSizeDTO {
  byteCount?: number;
  objectCount?: number;
}

// --- Cluster ---
export interface ClusterSummaryDTO {
  clustered?: boolean;
  connectedToCluster?: boolean;
  connectedNodeCount?: number;
  totalNodeCount?: number;
  connectedNodes?: string;
}

export interface ControllerStatusDTO {
  activeThreadCount?: number;
  terminatedThreadCount?: number;
  queued?: string;
  flowFilesQueued?: number;
  bytesQueued?: number;
  runningCount?: number;
  stoppedCount?: number;
  invalidCount?: number;
  disabledCount?: number;
  activeRemotePortCount?: number;
  inactiveRemotePortCount?: number;
  upToDateCount?: number;
  locallyModifiedCount?: number;
  staleCount?: number;
  locallyModifiedAndStaleCount?: number;
  syncFailureCount?: number;
}
