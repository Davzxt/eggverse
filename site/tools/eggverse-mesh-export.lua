--[[ Eggverse mesh exporter (for your own meshes)
  A .rbxl file only keeps the id of each mesh, not its shape. This script reads the shape of the meshes
  used by MeshParts and SpecialMeshes in your place and saves it in plain text inside the place, in
  Workspace > EggverseMeshes, so Eggverse Studio can show them.
  Roblox only lets a script read meshes that you (or your group) own, or that Roblox made. The others
  are listed in the Output and stay as boxes in Eggverse.
  1. Open YOUR place in Roblox Studio.
  2. Paste this whole script in View > Command Bar and press Enter. Wait for "Eggverse meshes saved".
  3. File > Save to File As... (.rbxl), then import that file in Eggverse Studio.
]]
local AssetService = game:GetService("AssetService")
local MAX_VERTS, MAX_FACES = 20000, 40000
local PIECE = 190000

local function meshIdOf(x)
	local ok, id = pcall(function()
		if x:IsA("MeshPart") then return x.MeshId end
		if x:IsA("SpecialMesh") and x.MeshType == Enum.MeshType.FileMesh then return x.MeshId end
		return ""
	end)
	if ok and type(id) == "string" and id ~= "" then return id end
	return nil
end

local ids, order = {}, {}
for _, x in ipairs(game:GetDescendants()) do
	local id = meshIdOf(x)
	if id and not ids[id] then ids[id] = true order[#order + 1] = id end
end

local function load(id)
	local ok, em = pcall(function() return AssetService:CreateEditableMeshAsync(Content.fromUri(id)) end)
	if ok and em then return em end
	ok, em = pcall(function() return AssetService:CreateEditableMeshAsync(id) end)
	if ok and em then return em end
	return nil, tostring(em)
end

local function num(v) return string.format("%.3f", v):gsub("%.?0+$", "") end

local old = workspace:FindFirstChild("EggverseMeshes")
if old then old:Destroy() end
local root = Instance.new("Folder")
root.Name = "EggverseMeshes"
local saved, skipped = 0, 0
for i, id in ipairs(order) do
	local em, err = load(id)
	if not em then
		skipped += 1
		warn("Eggverse: can't read " .. id .. " (only your own meshes can be read): " .. tostring(err))
	else
		local verts, faces = em:GetVertices(), em:GetFaces()
		if #verts > MAX_VERTS or #faces > MAX_FACES then
			skipped += 1
			warn(("Eggverse: %s has %d vertices, the most is %d"):format(id, #verts, MAX_VERTS))
		else
			local index, P, F = {}, table.create(#verts * 3), table.create(#faces * 3)
			for k, v in ipairs(verts) do
				index[v] = k - 1
				local p = em:GetPosition(v)
				P[#P + 1] = num(p.X) P[#P + 1] = num(p.Y) P[#P + 1] = num(p.Z)
			end
			for _, f in ipairs(faces) do
				local fv = em:GetFaceVertices(f)
				if #fv == 3 then for _, v in ipairs(fv) do F[#F + 1] = tostring(index[v]) end end
			end
			local data = "EGM1;" .. #verts .. ";" .. (#F / 3) .. ";" .. table.concat(P, ",") .. ";" .. table.concat(F, ",")
			local folder = Instance.new("Folder")
			folder.Name = tostring(i)
			local idv = Instance.new("StringValue")
			idv.Name = "Id"
			idv.Value = id
			idv.Parent = folder
			local n = 0
			for s = 1, #data, PIECE do
				n += 1
				local piece = Instance.new("StringValue")
				piece.Name = tostring(n)
				piece.Value = data:sub(s, s + PIECE - 1)
				piece.Parent = folder
			end
			folder.Parent = root
			saved += 1
		end
		pcall(function() em:Destroy() end)
	end
	if i % 10 == 0 then task.wait() end
end
root.Parent = workspace
print(("Eggverse meshes saved: %d meshes (%d could not be read). Now use File > Save to File As."):format(saved, skipped))
