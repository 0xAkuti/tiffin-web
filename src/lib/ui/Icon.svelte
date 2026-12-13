<script lang="ts" module>
  import type { Component } from "svelte";
  import Archive from "@lucide/svelte/icons/archive-arrow-up";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Branch from "@lucide/svelte/icons/git-branch";
  import ArrowUp from "@lucide/svelte/icons/circle-arrow-up";
  import Back from "@lucide/svelte/icons/chevron-left";
  import Bag from "@lucide/svelte/icons/shopping-bag";
  import BookOpen from "@lucide/svelte/icons/book-open";
  import Camera from "@lucide/svelte/icons/camera";
  import Check from "@lucide/svelte/icons/check";
  import CheckCircle from "@lucide/svelte/icons/circle-check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Clock from "@lucide/svelte/icons/clock";
  import Copy from "@lucide/svelte/icons/copy";
  import Cpu from "@lucide/svelte/icons/cpu";
  import Download from "@lucide/svelte/icons/download";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import External from "@lucide/svelte/icons/external-link";
  import Eye from "@lucide/svelte/icons/eye";
  import File from "@lucide/svelte/icons/file";
  import Fingerprint from "@lucide/svelte/icons/fingerprint-pattern";
  import Coins from "@lucide/svelte/icons/coins";
  import CreditCard from "@lucide/svelte/icons/credit-card";
  import Keyboard from "@lucide/svelte/icons/keyboard";
  import Gem from "@lucide/svelte/icons/gem";
  import Globe from "@lucide/svelte/icons/globe";
  import Grid from "@lucide/svelte/icons/layout-grid";
  import Hand from "@lucide/svelte/icons/hand";
  import RadioTower from "@lucide/svelte/icons/radio-tower";
  import HandMetal from "@lucide/svelte/icons/hand-metal";
  import Image from "@lucide/svelte/icons/image";
  import Info from "@lucide/svelte/icons/info";
  import Key from "@lucide/svelte/icons/key-round";
  import Laptop from "@lucide/svelte/icons/laptop";
  import Link from "@lucide/svelte/icons/link";
  import Lock from "@lucide/svelte/icons/lock";
  import LogOut from "@lucide/svelte/icons/log-out";
  import Monitor from "@lucide/svelte/icons/monitor";
  import Next from "@lucide/svelte/icons/chevron-right";
  import Notebook from "@lucide/svelte/icons/notebook-pen";
  import Package from "@lucide/svelte/icons/package";
  import Plug from "@lucide/svelte/icons/plug";
  import Plus from "@lucide/svelte/icons/plus";
  import Power from "@lucide/svelte/icons/power";
  import Qr from "@lucide/svelte/icons/qr-code";
  import Refresh from "@lucide/svelte/icons/refresh-cw";
  import Rotate from "@lucide/svelte/icons/rotate-ccw";
  import Scan from "@lucide/svelte/icons/scan-line";
  import Search from "@lucide/svelte/icons/search";
  import Settings from "@lucide/svelte/icons/settings";
  import Shield from "@lucide/svelte/icons/shield-check";
  import Sparkles from "@lucide/svelte/icons/sparkles";
  import Stop from "@lucide/svelte/icons/circle-stop";
  import Play from "@lucide/svelte/icons/circle-play";
  import Terminal from "@lucide/svelte/icons/square-terminal";
  import Trash from "@lucide/svelte/icons/trash";
  import Alert from "@lucide/svelte/icons/triangle-exclamation-point";
  import Unlock from "@lucide/svelte/icons/lock-open";
  import Upload from "@lucide/svelte/icons/upload";
  import Usb from "@lucide/svelte/icons/usb";
  import Users from "@lucide/svelte/icons/users";
  import X from "@lucide/svelte/icons/x";
  import Asterisk from "@lucide/svelte/icons/asterisk";
  import BadgeCheck from "@lucide/svelte/icons/badge-check";
  import Dices from "@lucide/svelte/icons/dices";
  import EyeOff from "@lucide/svelte/icons/eye-off";
  import RectangleEllipsis from "@lucide/svelte/icons/rectangle-ellipsis";
  import Spade from "@lucide/svelte/icons/spade";
  import Database from "@lucide/svelte/icons/database";
  import HardDrive from "@lucide/svelte/icons/hard-drive";
  import MemoryStick from "@lucide/svelte/icons/memory-stick";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Pointer from "@lucide/svelte/icons/pointer";
  import Wallet from "@lucide/svelte/icons/wallet";

  const ICONS: Record<string, Component<{ size?: number; strokeWidth?: number; "aria-hidden"?: "true" }>> = {
    alert: Alert,
    arrow: ArrowRight,
    "up-right": ArrowUpRight,
    branch: Branch,
    archive: Archive,
    asterisk: Asterisk,
    "badge-check": BadgeCheck,
    dice: Dices,
    "eye-off": EyeOff,
    password: RectangleEllipsis,
    spade: Spade,
    back: Back,
    bag: Bag,
    book: BookOpen,
    board: Cpu,
    broadcast: RadioTower,
    camera: Camera,
    check: Check,
    "check-circle": CheckCircle,
    coins: Coins,
    "chevron-down": ChevronDown,
    clock: Clock,
    copy: Copy,
    card: CreditCard,
    database: Database,
    disk: HardDrive,
    diamond: Gem,
    download: Download,
    external: External,
    eye: Eye,
    file: File,
    fingerprint: Fingerprint,
    globe: Globe,
    grid: Grid,
    hand: Hand,
    image: Image,
    info: Info,
    key: Key,
    keyboard: Keyboard,
    laptop: Laptop,
    link: Link,
    lock: Lock,
    logout: LogOut,
    memory: MemoryStick,
    monitor: Monitor,
    more: Ellipsis,
    next: Next,
    package: Package,
    pencil: Pencil,
    pointer: Pointer,
    plug: Plug,
    plus: Plus,
    power: Power,
    qr: Qr,
    refresh: Refresh,
    restore: Rotate,
    scan: Scan,
    search: Search,
    settings: Settings,
    shield: Shield,
    sparkle: Sparkles,
    stop: Stop,
    play: Play,
    terminal: Terminal,
    trash: Trash,
    unlock: Unlock,
    update: ArrowUp,
    upload: Upload,
    usb: Usb,
    users: Users,
    wallet: Wallet,
    wave: HandMetal,
    words: Notebook,
    x: X,
  };
</script>

<script lang="ts">
  let { name, size = 18, stroke = 1.75 }: { name: string; size?: number; stroke?: number } = $props();
  const C = $derived(ICONS[name] ?? Info);
</script>

<C {size} strokeWidth={stroke} aria-hidden="true" />
