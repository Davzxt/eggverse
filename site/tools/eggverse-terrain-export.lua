--[[ Eggverse terrain exporter (for your own places)
  Roblox Studio keeps Terrain in a format that only Roblox can read. This script reads your terrain with
  Terrain:ReadVoxels and saves it in plain text inside the place, in Workspace > EggverseTerrain.
  1. Open YOUR place in Roblox Studio.
  2. Optional: to choose the area, add an anchored Part named "EggverseTerrainBounds" that covers the terrain.
     Without it, 1024 x 384 x 1024 studs around the middle are read.
  3. Paste this whole script in View > Command Bar and press Enter. Wait for "Eggverse terrain saved".
  4. File > Save to File As... (.rbxl), then import that file in Eggverse Studio.
]]
local RES = 4 -- studs per voxel
local CODES = { Grass = 1, Ground = 2, Sand = 3, Rock = 4, Water = 5, Snow = 6, Mud = 7, Ice = 8, Slate = 9, Concrete = 10,
	Brick = 11, Asphalt = 12, Basalt = 13, CrackedLava = 14, Sandstone = 15, Salt = 16, Limestone = 17, Pavement = 18,
	LeafyGrass = 19, Cobblestone = 20, WoodPlanks = 21, Glacier = 22 }
local MAX_VOXELS = 16000000

local terrain = workspace.Terrain
local lo, hi = Vector3.new(-512, -128, -512), Vector3.new(512, 256, 512)
local bounds = workspace:FindFirstChild("EggverseTerrainBounds", true)
if bounds and bounds:IsA("BasePart") then
	lo = bounds.Position - bounds.Size / 2
	hi = bounds.Position + bounds.Size / 2
end
local function snap(v, f) return Vector3.new(f(v.X / RES) * RES, f(v.Y / RES) * RES, f(v.Z / RES) * RES) end
lo, hi = snap(lo, math.floor), snap(hi, math.ceil)
local nx, ny, nz = (hi.X - lo.X) / RES, (hi.Y - lo.Y) / RES, (hi.Z - lo.Z) / RES
if nx * ny * nz > MAX_VOXELS then
	error(("Eggverse: the area has %d voxels, the most is %d. Make EggverseTerrainBounds smaller."):format(nx * ny * nz, MAX_VOXELS))
end

local DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"
local function b36(n)
	if n == 0 then return "0" end
	local s = ""
	while n > 0 do local d = n % 36 s = DIGITS:sub(d + 1, d + 1) .. s n = (n - d) / 36 end
	return s
end
local runs, cur, count = {}, -1, 0
local function flush()
	if count > 0 then runs[#runs + 1] = count > 1 and (b36(cur) .. "*" .. b36(count)) or b36(cur) end
end
local function push(c)
	if c == cur then count += 1 else flush() cur, count = c, 1 end
end

-- voxels in order: x fastest, then z, then y (layers of 8 voxels, rows of 32, read in blocks)
local LY, LZ = 8, 32
for y0 = 0, ny - 1, LY do
	local ylen = math.min(LY, ny - y0)
	local layer = {} -- layer[ly][z] = {codes along x}
	for ly = 1, ylen do layer[ly] = {} end
	for z0 = 0, nz - 1, LZ do
		local zlen = math.min(LZ, nz - z0)
		local a = lo + Vector3.new(0, y0 * RES, z0 * RES)
		local b = a + Vector3.new(nx * RES, ylen * RES, zlen * RES)
		local mats, occ = terrain:ReadVoxels(Region3.new(a, b), RES)
		for ly = 1, ylen do
			for lz = 1, zlen do
				local row = table.create(nx, 0)
				for x = 1, nx do
					local m, o = mats[x][ly][lz], occ[x][ly][lz]
					if m ~= Enum.Material.Air and o >= 0.5 then row[x] = CODES[m.Name] or 2 end
				end
				layer[ly][z0 + lz] = row
			end
		end
		task.wait()
	end
	for ly = 1, ylen do
		for z = 1, nz do
			local row = layer[ly][z]
			for x = 1, nx do push(row[x]) end
		end
	end
	print(("Eggverse terrain: %d%%"):format(math.floor((y0 + ylen) / ny * 100)))
end
flush()

local data = table.concat(runs, ";")
local old = workspace:FindFirstChild("EggverseTerrain")
if old then old:Destroy() end
local folder = Instance.new("Folder")
folder.Name = "EggverseTerrain"
local info = Instance.new("StringValue")
info.Name = "Info"
info.Value = ("EGT1;%d;%d;%d;%d;%d;%d;%d"):format(RES, lo.X, lo.Y, lo.Z, nx, ny, nz)
info.Parent = folder
local PIECE = 190000
for i = 0, math.ceil(#data / PIECE) - 1 do
	local v = Instance.new("StringValue")
	v.Name = tostring(i + 1)
	v.Value = data:sub(i * PIECE + 1, (i + 1) * PIECE)
	v.Parent = folder
end
folder.Parent = workspace
print(("Eggverse terrain saved: %d x %d x %d voxels, %d characters. Now use File > Save to File As."):format(nx, ny, nz, #data))
