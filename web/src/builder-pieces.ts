import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  NearestFilter,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  type Texture,
} from "three";
import { makeBookcase } from "./bookcase.ts";
import { makeCabinFire } from "./cabin-fire.ts";
import { makeGlassDoors } from "./glass-doors.ts";
import { makeRoundTable } from "./round-table.ts";

const BUILT_PIECES = [
  { id: "log", label: "Log", category: "Wood" },
  { id: "post", label: "Post", category: "Wood" },
  { id: "rail", label: "Rail", category: "Wood" },
  { id: "lantern", label: "Lantern", category: "Light" },
  { id: "rock", label: "Rock", category: "Stone" },
  { id: "tree", label: "Tree", category: "Plants" },
  { id: "barrel", label: "Barrel", category: "Wood" },
  { id: "firewood", label: "Firewood", category: "Wood" },
  { id: "bush", label: "Bush", category: "Plants" },
  { id: "step", label: "Step", category: "Wood" },
  { id: "path-stone", label: "Path stone", category: "Stone" },
  { id: "chest", label: "Chest", category: "Wood" },
  { id: "table", label: "Table", category: "Wood" },
  { id: "bookshelf", label: "Bookshelf", category: "Wood" },
  { id: "fireplace", label: "Fireplace", category: "Stone" },
  { id: "glass-doors", label: "Glass doors", category: "Wood" },
] as const;

const MODEL_PIECES = [
  { id: "town-fence", label: "Fence", category: "Wood", model: "fantasy-town/fence.glb" },
  { id: "town-gate", label: "Gate", category: "Wood", model: "fantasy-town/fence-gate.glb" },
  { id: "town-planks", label: "Planks", category: "Wood", model: "fantasy-town/planks.glb" },
  { id: "town-wood-pillar", label: "Wood pillar", category: "Wood", model: "fantasy-town/pillar-wood.glb" },
  { id: "town-beam", label: "Timber beam", category: "Wood", model: "fantasy-town/overhang.glb" },
  { id: "town-wood-stairs", label: "Wood stairs", category: "Wood", model: "fantasy-town/stairs-wood.glb" },
  { id: "town-wood-wall", label: "Wood wall", category: "Wood", model: "fantasy-town/wall-wood.glb" },
  { id: "town-door", label: "Door", category: "Wood", model: "fantasy-town/wall-wood-door.glb" },
  { id: "town-shutters", label: "Shutters", category: "Wood", model: "fantasy-town/wall-wood-window-shutters.glb" },
  { id: "town-roof", label: "Roof", category: "Wood", model: "fantasy-town/roof.glb" },
  { id: "town-gable", label: "Gable", category: "Wood", model: "fantasy-town/roof-gable.glb" },
  { id: "town-cart", label: "Cart", category: "Wood", model: "fantasy-town/cart.glb" },
  { id: "town-lantern", label: "Post lantern", category: "Light", model: "medieval-village/lantern.glb" },
  { id: "town-rock", label: "Large rock", category: "Stone", model: "fantasy-town/rock-large.glb" },
  { id: "town-pebble", label: "Small rock", category: "Stone", model: "fantasy-town/rock-small.glb" },
  { id: "town-boulder", label: "Wide rock", category: "Stone", model: "fantasy-town/rock-wide.glb" },
  { id: "town-chimney", label: "Chimney", category: "Stone", model: "fantasy-town/chimney.glb" },
  { id: "town-stone-pillar", label: "Stone pillar", category: "Stone", model: "fantasy-town/pillar-stone.glb" },
  { id: "town-tree", label: "Round tree", category: "Plants", model: "fantasy-town/tree.glb" },
  { id: "town-tall-tree", label: "Tall tree", category: "Plants", model: "fantasy-town/tree-high.glb" },
  { id: "town-hedge", label: "Hedge", category: "Plants", model: "fantasy-town/hedge.glb" },
  { id: "town-mill", label: "Water mill", category: "Shore", model: "fantasy-town/watermill.glb" },
  { id: "nature-pine", label: "Pine", category: "Plants", model: "nature-kit/tree_pineDefaultA.glb", height: 5.2 },
  { id: "nature-tall-pine", label: "Tall pine", category: "Plants", model: "nature-kit/tree_pineTallA.glb", height: 6.4 },
  { id: "nature-small-pine", label: "Small pine", category: "Plants", model: "nature-kit/tree_pineSmallA.glb", height: 3.2 },
  { id: "nature-bush", label: "Leaf bush", category: "Plants", model: "nature-kit/plant_bush.glb", height: 1.1 },
  { id: "nature-grass", label: "Grass", category: "Plants", model: "nature-kit/grass.glb", height: 0.55 },
  { id: "nature-moss", label: "Moss", category: "Plants", model: "nature-kit/hanging_moss.glb", height: 0.9 },
  { id: "nature-mushroom", label: "Mushroom", category: "Plants", model: "nature-kit/mushroom_tan.glb", height: 0.4 },
  { id: "nature-stump", label: "Stump", category: "Wood", model: "nature-kit/stump_round.glb", height: 0.7 },
  { id: "nature-log", label: "Fallen log", category: "Wood", model: "nature-kit/log.glb", height: 0.55 },
  { id: "nature-log-stack", label: "Log stack", category: "Wood", model: "nature-kit/log_stack.glb", height: 0.9 },
  { id: "nature-campfire", label: "Campfire", category: "Wood", model: "nature-kit/campfire_logs.glb", height: 0.35 },
  { id: "nature-rock", label: "Shore rock", category: "Stone", model: "nature-kit/rock_largeA.glb", height: 0.55 },
  { id: "nature-pebble", label: "Pebble", category: "Stone", model: "nature-kit/rock_smallA.glb", height: 0.45 },
  { id: "nature-cliff", label: "Cliff", category: "Stone", model: "nature-kit/cliff_rock.glb", height: 2.2 },
  { id: "nature-path", label: "Stepping stone", category: "Stone", model: "nature-kit/path_stone.glb", height: 0.08 },
  { id: "nature-canoe", label: "Canoe", category: "Shore", model: "nature-kit/canoe.glb", height: 0.55 },
  { id: "nature-paddle", label: "Paddle", category: "Shore", model: "nature-kit/canoe_paddle.glb", height: 0.1 },
  { id: "nature-lily", label: "Lily", category: "Shore", model: "nature-kit/lily_small.glb", height: 0.08 },
  { id: "nature-bridge", label: "Wood bridge", category: "Shore", model: "nature-kit/bridge_wood.glb", height: 0.9 },
  { id: "survival-barrel", label: "Supply barrel", category: "Wood", model: "survival-kit/barrel.glb", height: 0.85 },
  { id: "survival-crate", label: "Crate", category: "Wood", model: "survival-kit/box.glb", height: 0.55 },
  { id: "survival-chest", label: "Camp chest", category: "Wood", model: "survival-kit/chest.glb", height: 0.48 },
  { id: "survival-fence", label: "Camp fence", category: "Wood", model: "survival-kit/fence.glb", height: 1.1 },
  { id: "survival-wood", label: "Wood bundle", category: "Wood", model: "survival-kit/resource-wood.glb", height: 0.28 },
  { id: "survival-sign", label: "Sign", category: "Wood", model: "survival-kit/signpost-single.glb", height: 1.6 },
  { id: "survival-shed", label: "Shed", category: "Wood", model: "survival-kit/structure.glb", height: 2.4 },
  { id: "survival-log", label: "Cut log", category: "Wood", model: "survival-kit/tree-log.glb", height: 0.45 },
  { id: "survival-bench", label: "Workbench", category: "Wood", model: "survival-kit/workbench.glb", height: 0.9 },
  { id: "survival-bedroll", label: "Bedroll", category: "Camp", model: "survival-kit/bedroll.glb", height: 0.28 },
  { id: "survival-bottle", label: "Bottle", category: "Camp", model: "survival-kit/bottle.glb", height: 0.28 },
  { id: "survival-bucket", label: "Bucket", category: "Camp", model: "survival-kit/bucket.glb", height: 0.38 },
  { id: "survival-axe", label: "Axe", category: "Camp", model: "survival-kit/tool-axe.glb", height: 0.8 },
  { id: "survival-pit", label: "Fire pit", category: "Stone", model: "survival-kit/campfire-pit.glb", height: 0.35 },
  { id: "survival-stones", label: "Stone pile", category: "Stone", model: "survival-kit/resource-stone.glb", height: 0.35 },
  { id: "survival-rock", label: "Camp rock", category: "Stone", model: "survival-kit/rock-a.glb", height: 0.7 },
  { id: "survival-fish", label: "Fish", category: "Shore", model: "survival-kit/fish.glb", height: 0.3 },
  { id: "survival-tree", label: "Camp tree", category: "Plants", model: "survival-kit/tree.glb", height: 4.8 },
  { id: "twelf-dock", label: "Dock", category: "Shore", model: "twelf-campsite/dock.glb" },
  { id: "twelf-dock-corner", label: "Dock corner", category: "Shore", model: "twelf-campsite/dock-corner.glb" },
  { id: "twelf-dock-end", label: "Dock end", category: "Shore", model: "twelf-campsite/dock-end.glb" },
  { id: "twelf-dock-ladder", label: "Dock ladder", category: "Shore", model: "twelf-campsite/dock-ladder.glb" },
  { id: "twelf-canoe", label: "Lake canoe", category: "Shore", model: "twelf-campsite/canoe.glb" },
  { id: "twelf-rowboat", label: "Rowboat", category: "Shore", model: "twelf-campsite/rowboat.glb" },
  { id: "twelf-paddle", label: "Lake paddle", category: "Shore", model: "twelf-campsite/paddle.glb" },
  { id: "twelf-bridge", label: "Log bridge", category: "Shore", model: "twelf-campsite/bridge.glb" },
  { id: "twelf-mooring", label: "Mooring post", category: "Shore", model: "twelf-campsite/mooring-post.glb" },
  { id: "twelf-creek-stones", label: "Creek stones", category: "Shore", model: "twelf-campsite/creek-stones.glb" },
  { id: "twelf-pine", label: "Forest pine", category: "Plants", model: "twelf-campsite/pine.glb" },
  { id: "twelf-small-pine", label: "Young pine", category: "Plants", model: "twelf-campsite/small-pine.glb" },
  { id: "twelf-fir", label: "Fir", category: "Plants", model: "twelf-campsite/fir.glb" },
  { id: "twelf-birch", label: "Birch", category: "Plants", model: "twelf-campsite/birch.glb" },
  { id: "twelf-reeds", label: "Reeds", category: "Plants", model: "twelf-campsite/reeds.glb" },
  { id: "twelf-lily", label: "Lily pads", category: "Plants", model: "twelf-campsite/lily-pads.glb" },
  { id: "twelf-bush", label: "Forest bush", category: "Plants", model: "twelf-campsite/bush.glb" },
  { id: "twelf-mushrooms", label: "Forest mushrooms", category: "Plants", model: "twelf-campsite/mushrooms.glb" },
  { id: "twelf-fallen-log", label: "Forest log", category: "Wood", model: "twelf-campsite/fallen-log.glb" },
  { id: "twelf-stump", label: "Tree stump", category: "Wood", model: "twelf-campsite/stump.glb" },
  { id: "twelf-woodshed", label: "Woodshed", category: "Wood", model: "twelf-campsite/woodshed.glb" },
  { id: "twelf-wall", label: "Log wall", category: "Wood", model: "twelf-campsite/log-wall.glb" },
  { id: "twelf-door", label: "Door wall", category: "Wood", model: "twelf-campsite/door-wall.glb" },
  { id: "twelf-roof", label: "Cabin roof", category: "Wood", model: "twelf-campsite/roof.glb" },
  { id: "twelf-rail", label: "Porch rail", category: "Wood", model: "twelf-campsite/porch-rail.glb" },
  { id: "twelf-step", label: "Cabin step", category: "Wood", model: "twelf-campsite/step.glb" },
  { id: "twelf-fence", label: "Yard fence", category: "Wood", model: "twelf-campsite/fence.glb" },
  { id: "twelf-gate", label: "Yard gate", category: "Wood", model: "twelf-campsite/gate.glb" },
  { id: "twelf-wood-pile", label: "Wood pile", category: "Wood", model: "twelf-campsite/wood-pile.glb" },
  { id: "twelf-seat", label: "Log seat", category: "Wood", model: "twelf-campsite/log-seat.glb" },
  { id: "twelf-lantern", label: "Camp lantern", category: "Light", model: "elleta-camp/lantern.glb" },
  { id: "twelf-boulder", label: "Boulder", category: "Stone", model: "twelf-campsite/boulder.glb" },
  { id: "twelf-cliff", label: "Rock cliff", category: "Stone", model: "twelf-campsite/cliff.glb" },
  { id: "twelf-standing", label: "Standing stone", category: "Stone", model: "twelf-campsite/standing-stone.glb" },
  { id: "twelf-flat", label: "Flat stone", category: "Stone", model: "twelf-campsite/flat-stone.glb" },
  { id: "twelf-stone-wall", label: "Stone wall", category: "Stone", model: "twelf-campsite/stone-wall.glb" },
  { id: "twelf-chimney", label: "Cabin chimney", category: "Stone", model: "twelf-campsite/chimney.glb" },
  { id: "twelf-fire", label: "Fire ring", category: "Camp", model: "twelf-campsite/fire-ring.glb" },
  { id: "twelf-block", label: "Chopping block", category: "Camp", model: "twelf-campsite/chopping-block.glb" },
  { id: "saltwind-dock", label: "Harbor dock", category: "Shore", model: "saltwind-harbor/dock.glb" },
  { id: "saltwind-dock-end", label: "Harbor ladder", category: "Shore", model: "saltwind-harbor/dock-end.glb" },
  { id: "saltwind-platform", label: "Harbor platform", category: "Shore", model: "saltwind-harbor/dock-platform.glb" },
  { id: "saltwind-stairs", label: "Dock stairs", category: "Shore", model: "saltwind-harbor/dock-stairs.glb" },
  { id: "saltwind-rail", label: "Harbor rail", category: "Shore", model: "saltwind-harbor/dock-rail.glb" },
  { id: "saltwind-bollard", label: "Iron bollard", category: "Shore", model: "saltwind-harbor/bollard.glb" },
  { id: "saltwind-pilings", label: "Mooring piles", category: "Shore", model: "saltwind-harbor/pilings.glb" },
  { id: "saltwind-quay", label: "Quay wall", category: "Stone", model: "saltwind-harbor/quay-wall.glb" },
  { id: "saltwind-quay-corner", label: "Quay corner", category: "Stone", model: "saltwind-harbor/quay-corner.glb" },
  { id: "saltwind-quay-stairs", label: "Quay stairs", category: "Stone", model: "saltwind-harbor/quay-stairs.glb" },
  { id: "saltwind-cottage", label: "Turf cottage", category: "Wood", model: "saltwind-harbor/turf-cottage.glb" },
  { id: "saltwind-boathouse", label: "Boathouse", category: "Wood", model: "saltwind-harbor/boathouse.glb" },
  { id: "saltwind-shed", label: "Net shed", category: "Wood", model: "saltwind-harbor/net-shed.glb" },
  { id: "saltwind-wall", label: "Harbor wall", category: "Wood", model: "saltwind-harbor/wall.glb" },
  { id: "saltwind-door", label: "Harbor door", category: "Wood", model: "saltwind-harbor/door.glb" },
  { id: "saltwind-window", label: "Harbor window", category: "Wood", model: "saltwind-harbor/window.glb" },
  { id: "saltwind-post", label: "Harbor post", category: "Wood", model: "saltwind-harbor/post.glb" },
  { id: "saltwind-roof", label: "Harbor roof", category: "Wood", model: "saltwind-harbor/roof.glb" },
  { id: "saltwind-floor", label: "Harbor floor", category: "Wood", model: "saltwind-harbor/floor.glb" },
  { id: "saltwind-rowboat", label: "Harbor rowboat", category: "Shore", model: "saltwind-harbor/rowboat.glb" },
  { id: "saltwind-fishing", label: "Fishing boat", category: "Shore", model: "saltwind-harbor/fishing-boat.glb" },
  { id: "saltwind-sailboat", label: "Sailboat", category: "Shore", model: "saltwind-harbor/sailboat.glb" },
  { id: "saltwind-oars", label: "Oars", category: "Shore", model: "saltwind-harbor/oars.glb" },
  { id: "saltwind-pine", label: "Harbor pine", category: "Plants", model: "saltwind-harbor/tall-pine.glb" },
  { id: "saltwind-small-pine", label: "Short harbor pine", category: "Plants", model: "saltwind-harbor/small-pine.glb" },
  { id: "saltwind-birch", label: "Harbor birch", category: "Plants", model: "saltwind-harbor/birch.glb" },
  { id: "saltwind-reeds", label: "Harbor reeds", category: "Plants", model: "saltwind-harbor/reeds.glb" },
  { id: "saltwind-rock", label: "Harbor rock", category: "Stone", model: "saltwind-harbor/large-rock.glb" },
  { id: "saltwind-driftwood", label: "Driftwood", category: "Shore", model: "saltwind-harbor/driftwood.glb" },
  { id: "saltwind-barrel", label: "Harbor barrel", category: "Wood", model: "saltwind-harbor/barrel.glb" },
  { id: "saltwind-fire", label: "Harbor fire", category: "Camp", model: "saltwind-harbor/firepit.glb" },
  { id: "saltwind-rack", label: "Drying rack", category: "Shore", model: "saltwind-harbor/drying-rack.glb" },
  { id: "saltwind-net", label: "Fishing net", category: "Shore", model: "saltwind-harbor/net.glb" },
  { id: "saltwind-anchor", label: "Anchor", category: "Shore", model: "saltwind-harbor/anchor.glb" },
  { id: "saltwind-lamp", label: "Harbor lamp", category: "Light", model: "saltwind-harbor/lamp.glb" },
  { id: "elleta-log-wall", label: "Camp log wall", category: "Wood", model: "elleta-camp/log-wall.glb" },
  { id: "elleta-wall", label: "Camp wall", category: "Wood", model: "elleta-camp/wall.glb" },
  { id: "elleta-door-wall", label: "Camp door wall", category: "Wood", model: "elleta-camp/door-wall.glb" },
  { id: "elleta-door", label: "Camp door", category: "Wood", model: "elleta-camp/door.glb" },
  { id: "elleta-window", label: "Camp window", category: "Wood", model: "elleta-camp/window-wall.glb" },
  { id: "elleta-roof", label: "Camp roof", category: "Wood", model: "elleta-camp/roof.glb" },
  { id: "elleta-stairs", label: "Camp stairs", category: "Wood", model: "elleta-camp/stairs.glb" },
  { id: "elleta-rail", label: "Camp rail", category: "Wood", model: "elleta-camp/rail.glb" },
  { id: "elleta-fence", label: "Camp fence", category: "Wood", model: "elleta-camp/fence.glb" },
  { id: "elleta-bridge", label: "Camp bridge", category: "Shore", model: "elleta-camp/bridge.glb" },
  { id: "elleta-lean-to", label: "Lean to", category: "Wood", model: "elleta-camp/lean-to.glb" },
  { id: "elleta-tower", label: "Watchtower", category: "Wood", model: "elleta-camp/watchtower.glb" },
  { id: "elleta-fire", label: "Cook fire", category: "Camp", model: "elleta-camp/campfire.glb" },
  { id: "elleta-lantern", label: "Trail lantern", category: "Light", model: "elleta-camp/lantern.glb" },
  { id: "elleta-wood", label: "Split wood", category: "Wood", model: "elleta-camp/wood-pile.glb" },
  { id: "elleta-bench", label: "Log bench", category: "Wood", model: "elleta-camp/bench.glb" },
  { id: "elleta-torch", label: "Torch", category: "Light", model: "elleta-camp/torch.glb" },
  { id: "elleta-barrel", label: "Oak barrel", category: "Wood", model: "elleta-camp/barrel.glb" },
  { id: "elleta-fish-rack", label: "Fish rack", category: "Shore", model: "elleta-camp/fish-rack.glb" },
  { id: "elleta-pine", label: "Camp pine", category: "Plants", model: "elleta-camp/pine.glb" },
  { id: "elleta-small-pine", label: "Young camp pine", category: "Plants", model: "elleta-camp/small-pine.glb" },
  { id: "elleta-birch", label: "Camp birch", category: "Plants", model: "elleta-camp/birch.glb" },
  { id: "elleta-fallen-log", label: "Camp log", category: "Wood", model: "elleta-camp/fallen-log.glb" },
  { id: "elleta-stump", label: "Camp stump", category: "Wood", model: "elleta-camp/stump.glb" },
  { id: "elleta-boulder", label: "Camp boulder", category: "Stone", model: "elleta-camp/boulder.glb" },
  { id: "elleta-cliff", label: "Camp cliff", category: "Stone", model: "elleta-camp/cliff.glb" },
  { id: "elleta-reeds", label: "Camp reeds", category: "Plants", model: "elleta-camp/reeds.glb" },
  { id: "elleta-bush", label: "Camp bush", category: "Plants", model: "elleta-camp/bush.glb" },
  { id: "elleta-mushrooms", label: "Camp mushrooms", category: "Plants", model: "elleta-camp/mushrooms.glb" },
  { id: "village-house", label: "Village house", category: "Wood", model: "medieval-village/house.glb" },
  { id: "village-cottage", label: "Small cottage", category: "Wood", model: "medieval-village/cottage.glb" },
  { id: "village-wall", label: "Village wall", category: "Wood", model: "medieval-village/wall.glb" },
  { id: "village-door-wall", label: "Village door wall", category: "Wood", model: "medieval-village/door-wall.glb" },
  { id: "village-window", label: "Village window", category: "Wood", model: "medieval-village/window.glb" },
  { id: "village-roof", label: "Village roof", category: "Wood", model: "medieval-village/roof.glb" },
  { id: "village-door", label: "Village door", category: "Wood", model: "medieval-village/door.glb" },
  { id: "village-stairs", label: "Village stairs", category: "Wood", model: "medieval-village/stairs.glb" },
  { id: "village-tower", label: "Village tower", category: "Wood", model: "medieval-village/tower.glb" },
  { id: "village-fence", label: "Village fence", category: "Wood", model: "medieval-village/fence.glb" },
  { id: "village-tall-fence", label: "Tall fence", category: "Wood", model: "medieval-village/tall-fence.glb" },
  { id: "village-barrel", label: "Village barrel", category: "Wood", model: "medieval-village/barrel.glb" },
  { id: "village-bench", label: "Village bench", category: "Wood", model: "medieval-village/bench.glb" },
  { id: "village-logs", label: "Village logs", category: "Wood", model: "medieval-village/logs.glb" },
  { id: "village-chest", label: "Village chest", category: "Wood", model: "medieval-village/chest.glb" },
  { id: "village-cart", label: "Village cart", category: "Wood", model: "medieval-village/cart.glb" },
  { id: "village-log", label: "Village log", category: "Wood", model: "medieval-village/log.glb" },
  { id: "village-stump", label: "Village stump", category: "Wood", model: "medieval-village/stump.glb" },
  { id: "village-lantern", label: "Village lantern", category: "Light", model: "medieval-village/lantern.glb" },
  { id: "village-chimney", label: "Village chimney", category: "Stone", model: "medieval-village/chimney.glb" },
  { id: "village-well", label: "Well", category: "Stone", model: "medieval-village/well.glb" },
  { id: "village-rock", label: "Village rock", category: "Stone", model: "medieval-village/rock.glb" },
  { id: "village-path", label: "Path tile", category: "Stone", model: "medieval-village/path.glb" },
  { id: "village-tree", label: "Village tree", category: "Plants", model: "medieval-village/tree.glb" },
  { id: "village-narrow-tree", label: "Narrow tree", category: "Plants", model: "medieval-village/narrow-tree.glb" },
  { id: "village-reeds", label: "Village reeds", category: "Plants", model: "medieval-village/reeds.glb" },
  { id: "village-mushroom", label: "Village mushroom", category: "Plants", model: "medieval-village/mushroom.glb" },
  { id: "village-boat", label: "Village boat", category: "Shore", model: "medieval-village/boat.glb" },
  { id: "village-paddle", label: "Village paddle", category: "Shore", model: "medieval-village/paddle.glb" },
  { id: "village-fire", label: "Village fire", category: "Camp", model: "medieval-village/fire.glb" },
] as const;

export const PIECES = [...BUILT_PIECES, ...MODEL_PIECES];

/**
 * The id of every piece the tray can place, whether it is hand-built or loaded from a
 * model.
 */
export type PieceId = (typeof PIECES)[number]["id"];

type BuiltId = (typeof BUILT_PIECES)[number]["id"];
type ModelId = (typeof MODEL_PIECES)[number]["id"];

const pieceIds = new Set<string>(PIECES.map((piece) => piece.id));
const modelIds = new Set<string>(MODEL_PIECES.map((piece) => piece.id));

/**
 * The model file and target height for a kit piece.
 *
 * `id` is the catalog id. Returns the file and height, with a null height
 * when the catalog leaves the model's own size. A hand-built piece has no
 * file, so this returns null. Does not load the file.
 */
export function pieceModel(id: string): { file: string; height: number | null } | null {
  const piece = MODEL_PIECES.find((item) => item.id === id);
  if (!piece) {
    return null;
  }
  return { file: piece.model, height: "height" in piece ? piece.height : null };
}

export const PIECE_PACKS = ["Cabin", "Town", "Nature", "Survival", "Campsite", "Harbor", "Trail", "Village"] as const;

const TREE_NAME = /tree|pine|(?:^|[^a-z])fir(?:[^a-z]|$)|birch/i;
const WALL_NAME = /wall/i;

/**
 * Whether a clear choice names this piece.
 *
 * `id` is the catalog id and `choice` is trees, walls, a category, or a pack.
 * Returns true when the piece matches that choice. An unknown id returns
 * false. Does not remove a piece.
 */
export function matchesClear(id: string, choice: string): boolean {
  const piece = PIECES.find((item) => item.id === id);
  if (!piece) {
    return false;
  }
  // Trees and walls match either the id or the plain label, so a kit piece
  // named in words still clears with the rest.
  if (choice === "trees") {
    return TREE_NAME.test(piece.id) || TREE_NAME.test(piece.label);
  }
  if (choice === "walls") {
    return WALL_NAME.test(piece.id) || WALL_NAME.test(piece.label);
  }
  if (choice.startsWith("category:")) {
    return piece.category === choice.slice("category:".length);
  }
  if (choice.startsWith("pack:")) {
    return piecePack(piece.id) === choice.slice("pack:".length);
  }
  return false;
}

/**
 * The clear menu: trees, walls, each category, and each pack.
 *
 * Takes no parameters. Returns the menu rows, with trees and walls first,
 * then categories in tray order, then packs. Does not clear the yard.
 */
export function clearChoices(): { id: string; label: string }[] {
  const kinds = trayGroups(PIECES).map((group) => ({
    id: `category:${group.category}`,
    label: group.category,
  }));
  const packs = PIECE_PACKS.map((name) => ({
    id: `pack:${name}`,
    label: `${name} pack`,
  }));
  return [
    { id: "trees", label: "Trees" },
    { id: "walls", label: "Walls" },
    ...kinds,
    ...packs,
  ];
}

/**
 * The pack a piece belongs to, taken from its id prefix.
 *
 * `id` is the catalog id. Returns the pack name. An id with no kit prefix is
 * part of the Cabin set. Does not look up the catalog row.
 */
export function piecePack(id: string): (typeof PIECE_PACKS)[number] {
  if (id.startsWith("town-")) {
    return "Town";
  }
  if (id.startsWith("nature-")) {
    return "Nature";
  }
  if (id.startsWith("survival-")) {
    return "Survival";
  }
  if (id.startsWith("twelf-")) {
    return "Campsite";
  }
  if (id.startsWith("saltwind-")) {
    return "Harbor";
  }
  if (id.startsWith("elleta-")) {
    return "Trail";
  }
  if (id.startsWith("village-")) {
    return "Village";
  }
  return "Cabin";
}

/**
 * Put an id at the front of the recent list.
 *
 * `recent` is the current list, `id` is the piece just used, and `limit` is
 * how many to keep, defaulting to eight. Returns a new list with that id
 * first, the older copy dropped, and the rest trimmed to the limit. Does not
 * change the source list.
 */
export function pushRecent(recent: readonly string[], id: string, limit = 8): string[] {
  return [id, ...recent.filter((item) => item !== id)].slice(0, limit);
}

/**
 * Group pieces by category, in the order those categories first appear.
 *
 * `pieces` is the tray list. Returns groups whose headings stay stable
 * because a later piece joins the group that already opened. Does not change
 * the source list.
 */
export function trayGroups<T extends { category: string }>(
  pieces: readonly T[],
): { category: string; pieces: T[] }[] {
  const groups: { category: string; pieces: T[] }[] = [];
  for (const piece of pieces) {
    let group = groups.find((item) => item.category === piece.category);
    if (!group) {
      group = { category: piece.category, pieces: [] };
      groups.push(group);
    }
    group.pieces.push(piece);
  }
  return groups;
}

/**
 * Keep pieces in the chosen category and pack whose labels contain every search word.
 *
 * `pieces` is the tray list, `query` is the search text, `category` is the
 * category or `All`, and `pack` is the pack or `All`. Returns the matching
 * pieces. An empty search keeps the pieces that already match the category
 * and pack. Does not change the source list.
 */
export function filterTray<T extends { id?: string; label: string; category: string }>(
  pieces: readonly T[],
  query: string,
  category: string,
  pack = "All",
): T[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter((word) => word.length > 0);
  return pieces.filter((piece) => {
    if (category !== "All" && piece.category !== category) {
      return false;
    }
    if (pack !== "All" && piecePack(piece.id ?? "") !== pack) {
      return false;
    }
    const label = piece.label.toLowerCase();
    return words.every((word) => label.includes(word));
  });
}

/**
 * Whether the tray should say that nothing matched.
 *
 * `count` is how many tiles remain. Returns true when the count is zero or
 * less. A search, a pack, or a category that hides every tile says so. Does
 * not change the tray.
 */
export function trayMissed(count: number): boolean {
  return count <= 0;
}

/**
 * Whether the id is a kit model rather than a hand-built mesh.
 *
 * `id` is a catalog id. Returns true for a kit model, so the scene knows to
 * load a file. Does not load the file.
 */
function isModelId(id: PieceId): id is ModelId {
  return modelIds.has(id);
}

/**
 * Whether a string is a piece id the tray knows.
 *
 * `value` is the id from a drop or a file. Returns true when the tray knows
 * it, so a bad drop or a bad file cannot enter the yard. Does not place a
 * piece.
 */
export function isPieceId(value: string): value is PieceId {
  return pieceIds.has(value);
}

/** Piece ids the yard can hold only once. The table is the writing desk, and the fireplace is the one hearth. */
const ONE_OF_A_KIND = new Set<string>(["table", "fireplace"]);

/**
 * Whether another copy of this piece may be added.
 *
 * `type` is the catalog id and `pieces` is the yard list. Returns true unless
 * the piece is one of a kind and the yard already has one, so the table and
 * the fireplace are placed only once. Does not add a piece.
 */
export function canAddPiece(type: string, pieces: readonly { type: string }[]): boolean {
  if (!ONE_OF_A_KIND.has(type)) {
    return true;
  }
  return !pieces.some((piece) => piece.type === type);
}

/**
 * Keep the first of each one-of-a-kind piece and drop the later copies.
 *
 * `existing` is the yard already placed and `incoming` is the pieces about to
 * be added. Returns the incoming pieces that may stay. A paste, a duplicate,
 * or a saved file then cannot end with two tables. Does not change either
 * source list.
 */
export function acceptPieces<T extends { type: string }>(
  existing: readonly { type: string }[],
  incoming: readonly T[],
): T[] {
  const held = new Set(existing.map((piece) => piece.type).filter((type) => ONE_OF_A_KIND.has(type)));
  const kept: T[] = [];
  for (const piece of incoming) {
    if (ONE_OF_A_KIND.has(piece.type)) {
      // The first copy already in the yard, or earlier in this batch, wins.
      if (held.has(piece.type)) {
        continue;
      }
      held.add(piece.type);
    }
    kept.push(piece);
  }
  return kept;
}

/**
 * Parts a hand-built piece can borrow. The lantern post uses this for the hall
 * lantern.
 */
export type PieceHooks = {
  lantern?: () => Group;
};

/**
 * Paint a small texture with hard pixels for the wood maps.
 *
 * `width` and `height` are the canvas size and `paint` draws the pixels.
 * Returns the texture, or null when there is no document or no 2d context,
 * and the wood then falls back to a flat color. Creates a canvas. Does not
 * attach the texture to a mesh.
 */
function pixelMap(
  width: number,
  height: number,
  paint: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): Texture | null {
  if (typeof document === "undefined") {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  paint(ctx, width, height);
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

let barkMap: Texture | null | undefined;
let plankMap: Texture | null | undefined;

/**
 * The bark texture, painted on the first call and reused after that.
 *
 * Takes no parameters. Returns the texture, or null when the paint failed.
 * A later call returns the same result, including a failed paint. Paints
 * once and keeps the result.
 */
function bark(): Texture | null {
  if (barkMap !== undefined) {
    return barkMap;
  }
  barkMap = pixelMap(32, 16, (ctx, w, h) => {
    ctx.fillStyle = "#7a5438";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      const tone = 70 + ((y * 3) % 5) * 12;
      ctx.fillStyle = `rgba(${tone + 28}, ${tone}, ${tone - 24}, 0.45)`;
      ctx.fillRect(0, y, w, 1);
    }
  });
  return barkMap;
}

/**
 * The plank texture, painted on the first call and reused after that.
 *
 * Takes no parameters. Returns the texture, or null when the paint failed.
 * A later call returns the same result, including a failed paint. Paints
 * once and keeps the result.
 */
function plank(): Texture | null {
  if (plankMap !== undefined) {
    return plankMap;
  }
  plankMap = pixelMap(32, 32, (ctx, w, h) => {
    const boards = ["#8d6242", "#9a6c48", "#7d5838", "#a4744e"];
    const bh = 8;
    for (let y = 0; y < h; y += bh) {
      ctx.fillStyle = boards[(y / bh) % boards.length] ?? "#8d6242";
      ctx.fillRect(0, y, w, bh);
      ctx.fillStyle = "rgba(36, 20, 12, 0.55)";
      ctx.fillRect(0, y, w, 1);
    }
  });
  return plankMap;
}

/**
 * A Lambert material tinted over the bark map.
 *
 * `tint` is the map tint and `bare` is the flat color used when the map
 * could not be painted. Returns a new material. Does not paint the map
 * again after the first call.
 */
function wood(tint: number, bare: number): MeshLambertMaterial {
  const map = bark();
  if (!map) {
    return new MeshLambertMaterial({ color: bare, flatShading: true });
  }
  return new MeshLambertMaterial({ color: tint, map, flatShading: true });
}

/**
 * A Lambert material tinted over the plank map.
 *
 * `tint` is the map tint and `bare` is the flat color used when the map
 * could not be painted. Returns a new material. Does not paint the map
 * again after the first call.
 */
function boards(tint: number, bare: number): MeshLambertMaterial {
  const map = plank();
  if (!map) {
    return new MeshLambertMaterial({ color: bare, flatShading: true });
  }
  return new MeshLambertMaterial({ color: tint, map, flatShading: true });
}

/**
 * A short log on its side, resting on the ground.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeLog(): Group {
  const root = new Group();
  const log = new Mesh(new CylinderGeometry(0.09, 0.1, 1.15, 7), wood(0xfff6ea, 0x8d6242));
  log.rotation.z = Math.PI / 2;
  log.position.y = 0.1;
  root.add(log);
  return root;
}

/**
 * A standing post, thicker at the base.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makePost(): Group {
  const root = new Group();
  const post = new Mesh(new CylinderGeometry(0.16, 0.22, 1.8, 8), wood(0xfff6ea, 0x8d6242));
  post.position.y = 0.9;
  root.add(post);
  return root;
}

/**
 * A fence bay made of two posts and two rails.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeRail(): Group {
  const root = new Group();
  const timber = wood(0xfff6ea, 0x8d6242);
  for (const x of [-0.8, 0.8]) {
    const post = new Mesh(new CylinderGeometry(0.075, 0.09, 1.08, 8), timber);
    post.position.set(x, 0.54, 0);
    root.add(post);
  }
  for (const y of [0.48, 0.92]) {
    const rail = new Mesh(new CylinderGeometry(0.09, 0.09, 1.6, 8), timber);
    rail.rotation.z = Math.PI / 2;
    rail.position.y = y;
    root.add(rail);
  }
  return root;
}

/**
 * A glowing box hung on the lantern post when the hall lantern is not supplied.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function fallbackLamp(): Group {
  const root = new Group();
  const cage = new Mesh(
    new BoxGeometry(0.28, 0.5, 0.06),
    new MeshLambertMaterial({ color: 0xffc488, emissive: 0x9a6a3a }),
  );
  root.add(cage);
  return root;
}

/**
 * A post with the trail lantern sitting on top.
 *
 * `hooks` may supply the hall lantern. Returns the mesh group, using the
 * glowing box when that lantern is not supplied. Does not add it to a scene.
 */
function makeLantern(hooks: PieceHooks): Group {
  const root = new Group();
  const post = new Mesh(new CylinderGeometry(0.08, 0.1, 1.15, 8), wood(0xfff6ea, 0x8d6242));
  post.position.y = 0.575;
  root.add(post);
  const lamp = hooks.lantern?.() ?? fallbackLamp();
  lamp.position.y = 1.35;
  root.add(lamp);
  return root;
}

/**
 * A low, wide rock sitting on the ground.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeRock(): Group {
  const root = new Group();
  const rock = new Mesh(
    new SphereGeometry(0.45, 6, 5),
    new MeshLambertMaterial({ color: 0x6e6860, flatShading: true }),
  );
  rock.scale.set(1.4, 0.58, 1.1);
  rock.position.y = 0.45 * 0.58;
  root.add(rock);
  return root;
}

/**
 * A pine shaped to about six meters, from a trunk and a stack of cones.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeTree(): Group {
  const h = 6;
  const trunkRadius = Math.max(0.08, h * 0.011);
  const trunkHeight = h * 0.36;
  const crownRadius = h * 0.15;
  const root = new Group();
  const trunk = new Mesh(
    new CylinderGeometry(trunkRadius * 0.55, trunkRadius, trunkHeight, 6),
    new MeshLambertMaterial({ color: 0x3a2a1c }),
  );
  trunk.position.y = trunkHeight / 2;
  root.add(trunk);
  const crown = new Group();
  crown.position.y = trunkHeight * 0.82;
  const leaf = new MeshLambertMaterial({ color: 0x1c3828, flatShading: true });
  const dark = new MeshLambertMaterial({ color: 0x12261c, flatShading: true });
  const layers: Array<[number, number, number, MeshLambertMaterial, number, number]> = [
    [0.0, 0.22, 1.12, dark, 0.32, 0.08],
    [0.18, 0.2, 0.8, leaf, -0.26, 0.2],
    [0.36, 0.17, 0.54, leaf, 0.16, -0.18],
    [0.52, 0.14, 0.32, dark, -0.08, 0.1],
    [0.68, 0.11, 0.15, leaf, 0.03, 0],
  ];
  for (const [sy, sh, sr, material, ox, oz] of layers) {
    const cone = new Mesh(new ConeGeometry(crownRadius * sr, h * sh, 6), material);
    cone.position.set(ox, h * sy, oz);
    crown.add(cone);
  }
  root.add(crown);
  return root;
}

/**
 * A barrel with two metal hoops.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeBarrel(): Group {
  const root = new Group();
  const body = new Mesh(new CylinderGeometry(0.22, 0.24, 0.58, 8), wood(0xfff6ea, 0x8d6242));
  body.position.y = 0.29;
  root.add(body);
  const hoop = new MeshLambertMaterial({ color: 0x6a625c });
  for (const y of [0.12, 0.4]) {
    const band = new Mesh(new TorusGeometry(0.235, 0.012, 4, 10), hoop);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    root.add(band);
  }
  return root;
}

/**
 * A small pile of split sticks.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeFirewood(): Group {
  const root = new Group();
  const timber = wood(0xfff6ea, 0x8d6242);
  for (let i = 0; i < 4; i += 1) {
    const stick = new Mesh(new CylinderGeometry(0.035, 0.04, 0.5, 5), timber);
    stick.rotation.z = Math.PI / 2;
    stick.position.set((i - 1.5) * 0.09, 0.04 + (i % 2) * 0.07, 0);
    root.add(stick);
  }
  return root;
}

/**
 * A shrub with a few blades of grass around its base.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeBush(): Group {
  const root = new Group();
  const dark = new MeshLambertMaterial({ color: 0x1a3324, flatShading: true });
  const bush = new MeshLambertMaterial({ color: 0x244232, flatShading: true });
  const grass = new MeshLambertMaterial({ color: 0x3d5a32, flatShading: true });
  const shrub = new Mesh(new ConeGeometry(0.42, 0.55, 6), dark);
  shrub.position.y = 0.275;
  root.add(shrub);
  const top = new Mesh(new SphereGeometry(0.22, 6, 5), bush);
  top.position.y = 0.5;
  root.add(top);
  for (const [dx, dz] of [[0.18, 0.08], [-0.16, 0.1], [0.05, -0.16]] as const) {
    const blade = new Mesh(new ConeGeometry(0.08, 0.28, 4), grass);
    blade.position.set(dx, 0.14, dz);
    root.add(blade);
  }
  return root;
}

/**
 * A single wooden tread.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeStep(): Group {
  const root = new Group();
  const step = new Mesh(new BoxGeometry(1.6, 0.1, 0.44), boards(0xfff6ea, 0x8d6242));
  step.position.y = 0.05;
  root.add(step);
  return root;
}

/**
 * A flat stone slab for a path.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makePathStone(): Group {
  const root = new Group();
  const slab = new Mesh(
    new BoxGeometry(1.15, 0.08, 0.55),
    new MeshLambertMaterial({ color: 0x9a9188, flatShading: true }),
  );
  slab.position.y = 0.04;
  root.add(slab);
  return root;
}

/**
 * A wooden chest with a curved lid, iron bands, and a hasp.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function makeChest(): Group {
  const root = new Group();
  const timber = new MeshLambertMaterial({ color: 0x7a5a44, flatShading: true });
  const iron = new MeshLambertMaterial({ color: 0x6a625c });
  const chest = new Mesh(new BoxGeometry(0.44, 0.3, 0.64), timber);
  chest.position.y = 0.15;
  root.add(chest);
  // A half cylinder, laid along the chest and turned so the round face is up.
  // Scale the curve flat so the lid is a shallow barrel, not a tall half-pipe.
  const lid = new Mesh(new CylinderGeometry(0.22, 0.22, 0.64, 8, 1, false, 0, Math.PI), timber);
  lid.rotation.x = Math.PI / 2;
  lid.rotation.z = Math.PI / 2;
  lid.scale.set(1, 1, 0.45);
  lid.position.y = 0.3;
  root.add(lid);
  for (const dz of [-0.2, 0.2]) {
    const band = new Mesh(new BoxGeometry(0.456, 0.316, 0.04), iron);
    band.position.set(0, 0.15, dz);
    root.add(band);
  }
  const hasp = new Mesh(new BoxGeometry(0.02, 0.1, 0.07), iron);
  hasp.position.set(0.23, 0.24, 0);
  root.add(hasp);
  return root;
}

/**
 * A plain box that holds a model's place until its file has loaded.
 *
 * Takes no parameters. Returns the mesh group. Does not add it to a scene.
 */
function standIn(): Group {
  const root = new Group();
  const mesh = new Mesh(
    new BoxGeometry(0.8, 0.6, 0.8),
    new MeshLambertMaterial({ color: 0x6a5344, flatShading: true }),
  );
  mesh.position.y = 0.3;
  root.add(mesh);
  return root;
}

/**
 * Build a piece mesh.
 *
 * `id` is the catalog id and `hooks` may supply the hall lantern, defaulting
 * to none. Returns a hand-built mesh, or the stand-in box for a model piece.
 * The scene swaps in the file when it arrives. Does not add the mesh to a
 * scene.
 */
export function makePiece(id: PieceId, hooks: PieceHooks = {}): Group {
  if (isModelId(id)) {
    return standIn();
  }
  return makeBuilt(id, hooks);
}

/**
 * Build one hand-made piece.
 *
 * `id` is a hand-built catalog id and `hooks` may supply the hall lantern.
 * Returns the mesh group. The final branch throws if an id is added to the
 * catalog and left out of this switch. Does not add the mesh to a scene.
 */
function makeBuilt(id: BuiltId, hooks: PieceHooks): Group {
  switch (id) {
    case "log":
      return makeLog();
    case "post":
      return makePost();
    case "rail":
      return makeRail();
    case "lantern":
      return makeLantern(hooks);
    case "rock":
      return makeRock();
    case "tree":
      return makeTree();
    case "barrel":
      return makeBarrel();
    case "firewood":
      return makeFirewood();
    case "bush":
      return makeBush();
    case "step":
      return makeStep();
    case "path-stone":
      return makePathStone();
    case "chest":
      return makeChest();
    case "table":
      return makeRoundTable();
    case "bookshelf":
      return makeBookcase({ atOrigin: true }).root;
    case "fireplace":
      return makeCabinFire().root;
    case "glass-doors":
      return makeGlassDoors().root;
    default: {
      const unknown: never = id;
      throw new Error("Unknown piece " + unknown);
    }
  }
}
