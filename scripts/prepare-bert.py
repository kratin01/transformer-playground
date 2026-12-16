"""Prepare Google's English 4-layer BERT for the local WebAssembly runtime."""
from pathlib import Path
from hashlib import sha256
import json
import sys
from urllib.request import urlopen
import torch

source = "https://huggingface.co/google/bert_uncased_L-4_H-512_A-8/resolve/606e4d55252882ac25ba1f1d1a182075830f5a90/"
cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".cache/bert")
out = Path("public/bert")
cache.mkdir(parents=True, exist_ok=True)
out.mkdir(parents=True, exist_ok=True)
torch.set_num_threads(4)


def checkpoint(name, expected):
    path = cache / name
    if path.exists():
        data = path.read_bytes()
    else:
        with urlopen(source + name, timeout=180) as res:
            data = res.read()
    if sha256(data).hexdigest() != expected:
        raise ValueError("Unexpected checkpoint hash for " + name)
    if not path.exists():
        path.write_bytes(data)
    return path


vocab = checkpoint("vocab.txt", "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3")
model = checkpoint("pytorch_model.bin", "a8c37082c47a788354dffd42a26fd83f81bde8bb3010b68b30b4d9506e3b7c28")
state = torch.load(model, map_location="cpu", weights_only=True)
assert torch.equal(state["cls.predictions.decoder.weight"], state["bert.embeddings.word_embeddings.weight"])
assert torch.equal(state["cls.predictions.bias"], state["cls.predictions.decoder.bias"])
assert len(vocab.read_text(encoding="utf8").splitlines()) == 30522
(out / "vocab.txt").write_bytes(vocab.read_bytes())
tensors = {}
packed = bytearray()
for name, tensor in state.items():
    if name.startswith(("bert.pooler.", "cls.seq_relationship.", "cls.predictions.decoder.")):
        continue
    key = {"bert.embeddings.word_embeddings.weight": "wte.weight",
           "cls.predictions.bias": "wte.bias",
           "bert.embeddings.position_embeddings.weight": "wpe.weight"}.get(name, name)
    tensor = tensor.float().contiguous()
    meta = {"offset": len(packed), "size": tensor.numel()}
    if tensor.dim() == 2 and key not in ("wpe.weight", "bert.embeddings.token_type_embeddings.weight"):
        scales = tensor.abs().amax(dim=1).div(127)
        scales[scales == 0] = 1
        weights = torch.round(tensor / scales[:, None]).clamp(-127, 127).to(torch.int8)
        meta.update(rows=tensor.shape[0], cols=tensor.shape[1])
        packed.extend(weights.numpy().tobytes())
        packed.extend(scales.numpy().astype("<f4").tobytes())
    else:
        packed.extend(tensor.numpy().astype("<f4").tobytes())
    tensors[key] = meta

chunks = []
for offset in range(0, len(packed), 1048576):
    data = packed[offset:offset + 1048576]
    name = sha256(data).hexdigest()[:16] + ".bin"
    (out / name).write_bytes(data)
    chunks.append(dict(file=name, offset=offset, size=len(data)))
(out / "index.json").write_bytes(json.dumps(dict(tensors=tensors, chunks=chunks, bytes=len(packed)),
                                            separators=(",", ":")).encode())
print("BERT Small:", len(packed), "bytes,", len(chunks), "chunks,", sha256(packed).hexdigest())
