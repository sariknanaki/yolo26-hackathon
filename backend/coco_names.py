"""COCO 80 class names — fallback when model metadata has generic class{id} labels."""

COCO80: list[str] = [
    "person",
    "bicycle",
    "car",
    "motorcycle",
    "airplane",
    "bus",
    "train",
    "truck",
    "boat",
    "traffic light",
    "fire hydrant",
    "stop sign",
    "parking meter",
    "bench",
    "bird",
    "cat",
    "dog",
    "horse",
    "sheep",
    "cow",
    "elephant",
    "bear",
    "zebra",
    "giraffe",
    "backpack",
    "umbrella",
    "handbag",
    "tie",
    "suitcase",
    "frisbee",
    "skis",
    "snowboard",
    "sports ball",
    "kite",
    "baseball bat",
    "baseball glove",
    "skateboard",
    "surfboard",
    "tennis racket",
    "bottle",
    "wine glass",
    "cup",
    "fork",
    "knife",
    "spoon",
    "bowl",
    "banana",
    "apple",
    "sandwich",
    "orange",
    "broccoli",
    "carrot",
    "hot dog",
    "pizza",
    "donut",
    "cake",
    "chair",
    "couch",
    "potted plant",
    "bed",
    "dining table",
    "toilet",
    "tv",
    "laptop",
    "mouse",
    "remote",
    "keyboard",
    "cell phone",
    "microwave",
    "oven",
    "toaster",
    "sink",
    "refrigerator",
    "book",
    "clock",
    "vase",
    "scissors",
    "teddy bear",
    "hair drier",
    "toothbrush",
]


def is_generic_class_name(name: str) -> bool:
    s = str(name).strip().lower()
    return s.startswith("class") or s.startswith("cls")


def resolve_class_name(
    cls_id: int,
    names: dict | list | tuple | None = None,
    model_names: dict | list | tuple | None = None,
) -> str:
    """Resolve YOLO class id to human label (COCO80 fallback)."""
    sources = [names, model_names]
    for src in sources:
        if not src:
            continue
        if isinstance(src, dict):
            for key in (cls_id, str(cls_id)):
                if key in src:
                    candidate = str(src[key])
                    if not is_generic_class_name(candidate):
                        return candidate
        elif isinstance(src, (list, tuple)) and 0 <= cls_id < len(src):
            candidate = str(src[cls_id])
            if not is_generic_class_name(candidate):
                return candidate
    if 0 <= cls_id < len(COCO80):
        return COCO80[cls_id]
    return f"class{cls_id}"
