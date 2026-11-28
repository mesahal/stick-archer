/**
 * The slice of the Photon Realtime JS SDK (`photon-realtime`, untyped CommonJS) that PhotonClient
 * uses. Keeping it here means photonClient.ts can be unit-tested against a fake `Lbc`.
 */

export interface PhotonActor {
  actorNr: number;
  /** Published because the room is created with publishUserId (the SDK does this by default). */
  userId: string;
  /** True for this client's own actor. */
  isLocal: boolean;
  getCustomProperties(): Record<string, unknown>;
  setCustomProperties(p: Record<string, unknown>): void;
  isSuspended(): boolean;
}

export interface PhotonRoom {
  name: string;
  getCustomProperties(): Record<string, unknown>;
  setCustomProperties(p: Record<string, unknown>): void;
  setIsOpen(open: boolean): void;
}

export interface CreateRoomOptions {
  maxPlayers: number;
  isVisible: boolean;
  isOpen?: boolean;
  /** Player TTL: a dropped player keeps their seat this long (ms). */
  suspendedPlayerLiveTime: number;
  emptyRoomLiveTime: number;
  customGameProperties: Record<string, unknown>;
  propsListedInLobby: string[];
}

/** Photon's LoadBalancingClient, as far as the game uses it. */
export interface Lbc {
  state(): number;
  setUserId(id: string): void;
  /** After login: the id Photon's auth (photonAuth) assigned — the Firebase uid. */
  getUserId(): string;
  setCustomAuthentication(params: string, type: number): void;
  connectToRegionMaster(region: string): boolean;
  joinRandomOrCreateRoom(
    join: { expectedCustomRoomProperties: Record<string, unknown>; expectedMaxPlayers: number },
    name: string | undefined,
    create: CreateRoomOptions,
  ): boolean;
  joinRoom(name: string, join: { createIfNotExists: boolean }, create: CreateRoomOptions): boolean;
  reconnectAndRejoin(): boolean;
  leaveRoom(): void;
  disconnect(): void;
  raiseEvent(code: number, data: unknown, opts: { receivers: number }): void;
  isJoinedToRoom(): boolean;
  myRoom(): PhotonRoom;
  myActor(): PhotonActor;
  myRoomActorsArray(): PhotonActor[];
  myRoomMasterActorNr(): number;
  getServerTimeMs(): number;
  getRtt(): number;

  onStateChange: (state: number) => void;
  onError: (code: number, msg: string) => void;
  onOperationResponse: (errorCode: number, errorMsg: string, opCode: number, content: unknown) => void;
  onJoinRoom: (createdByMe: boolean) => void;
  onActorJoin: (actor: PhotonActor) => void;
  onActorLeave: (actor: PhotonActor, cleanup: boolean) => void;
  onActorSuspend: (actor: PhotonActor) => void;
  onMyRoomPropertiesChange: () => void;
  onEvent: (code: number, content: unknown, actorNr: number) => void;
}

/** Numeric constants the adapter needs (values from the SDK's own enums). */
export interface PhotonConsts {
  State: { Error: number; ConnectedToMaster: number; JoinedLobby: number; Joined: number; Disconnected: number };
  ReceiverOthers: number;
  CustomAuth: number;
  Err: { MaxCcuReached: number; CustomAuthenticationFailed: number; InvalidAuthentication: number; ServerFull: number };
}

interface PhotonModule {
  ConnectionProtocol: { Wss: number };
  PhotonPeer: { setWebSocketImpl(impl: unknown): void };
  LoadBalancing: {
    LoadBalancingClient: (new (protocol: number, appId: string, appVersion: string) => Lbc) & {
      State: PhotonConsts['State'];
    };
    Constants: {
      ReceiverGroup: { Others: number };
      CustomAuthenticationType: { Custom: number };
      ErrorCode: PhotonConsts['Err'];
    };
  };
}

let loaded: Promise<{ mod: PhotonModule; consts: PhotonConsts }> | null = null;

/** Loads the SDK on first use (it's only needed for online duels). */
export function loadPhoton() {
  loaded ??= import('photon-realtime').then((m) => {
    const mod = ((m as { default?: unknown }).default ?? m) as PhotonModule;
    // The npm build installs a Node `ws` wrapper; use the browser's own WebSocket instead.
    if (typeof WebSocket !== 'undefined') mod.PhotonPeer.setWebSocketImpl(WebSocket);
    const C = mod.LoadBalancing.Constants;
    const consts: PhotonConsts = {
      State: mod.LoadBalancing.LoadBalancingClient.State,
      ReceiverOthers: C.ReceiverGroup.Others,
      CustomAuth: C.CustomAuthenticationType.Custom,
      Err: C.ErrorCode,
    };
    return { mod, consts };
  });
  return loaded;
}

export async function createLbc(appId: string, appVersion: string): Promise<{ lbc: Lbc; consts: PhotonConsts }> {
  const { mod, consts } = await loadPhoton();
  const lbc = new mod.LoadBalancing.LoadBalancingClient(mod.ConnectionProtocol.Wss, appId, appVersion);
  return { lbc, consts };
}
