"""Reading and writing GLB files with nothing but numpy."""
import json, struct
import numpy as np

KIND = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class Glb:
    def __init__(self, data: bytes):
        size = struct.unpack("<I", data[12:16])[0]
        self.json = json.loads(data[20:20 + size])
        self.bin = data[28 + size:]

    def view(self, i):
        v = self.json["bufferViews"][i]
        start = v.get("byteOffset", 0)
        return self.bin[start:start + v["byteLength"]], v.get("byteStride")

    def read(self, i):
        a = self.json["accessors"][i]
        kind, width = np.dtype(KIND[a["componentType"]]), WIDTH[a["type"]]
        data, stride = self.view(a["bufferView"])
        start, row = a.get("byteOffset", 0), kind.itemsize * width
        stride = stride or row
        rows = np.lib.stride_tricks.as_strided(np.frombuffer(data, np.uint8, offset=start), (a["count"], row), (stride, 1))
        return np.ascontiguousarray(rows).view(kind).reshape(a["count"], width)

    def picture(self, i):
        image = self.json["images"][i]
        return self.view(image["bufferView"])[0]
