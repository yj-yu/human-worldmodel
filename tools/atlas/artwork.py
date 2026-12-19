"""Render the bundled navigation artwork with the Studio's own WebGL2 renderer."""

import shutil

from playwright.sync_api import sync_playwright

VIEWS = {
    "vascular": {
        "view": {"target": [0, 1.33, 0], "radius": 0.77, "yaw": -0.37, "pitch": 0.12},
        "layers": {"skin": 0.82, "vasculature": 1},
        "mask": {"heart": 1, "coronary": 1, "hair": 0},
    },
    "skin": {
        "view": {"target": [0, 0.00017, -0.00035], "radius": 0.00815, "yaw": 0.38, "pitch": 0.28},
        "study": True,
        "layers": {"tissue": 1, "adnexa": 1, "blood": 1, "nerve": 1},
    },
    "skeleton": {
        "view": {"target": [0, 1.61, 0.02], "radius": 0.383, "yaw": 0.44, "pitch": 0.14},
        "layers": {"skeleton": 1},
    },
    "muscles": {
        "view": {"target": [0.069, 1.318, 0.019], "radius": 0.61, "yaw": 0.6, "pitch": 0.12},
        "layers": {"muscles": 1, "skeleton": 0.24},
    },
    "heart": {
        "view": {"target": [0.011, 1.331, 0.026], "radius": 0.317, "yaw": -0.2, "pitch": 0.1},
        "onlyHeart": True,
        "layers": {"organs": 1, "vasculature": 1},
    },
    "heart-flow": {
        "view": {"target": [0.013, 1.323, 0.024], "radius": 0.247, "yaw": -0.21, "pitch": 0.06},
        "flow": {"keys": ["FJ2423"], "oxygenated": False},
        "layers": {},
    },
    "liver": {
        "view": {"target": [-0.01, 1.189, 0.018], "radius": 0.346, "yaw": -0.61, "pitch": 0.15},
        "layers": {},
        "mask": {"liver": 1, "bile": 1},
    },
    "kidneys": {
        "view": {"target": [0.007, 1.112, -0.006], "radius": 0.3, "yaw": 3.05, "pitch": 0.06},
        "layers": {},
        "mask": {"kidney": 1, "urinary": 0.28},
    },
    "brain": {
        "view": {"target": [0, 1.623, -0.007], "radius": 0.299, "yaw": -1.1, "pitch": 0.2},
        "layers": {},
        "mask": {
            "brain": 1,
            "brainstem": 1,
            "cerebellum": 1,
            "deep brain": 1,
            "white matter": 1,
            "ventricles": 1,
        },
    },
    "brain-section": {
        "view": {"target": [0, 1.626, -0.01], "radius": 0.302, "yaw": 1.570796, "pitch": 0},
        "layers": {},
    },
    "brain-arteries": {
        "view": {"target": [0, 1.602, -0.007], "radius": 0.305, "yaw": -0.679, "pitch": 0.126},
        "layers": {},
        "mask": {"cerebral arteries": 1, "brain": 0.09, "brainstem": 0.108, "cerebellum": 0.11},
        "arterialView": 1,
    },
    "brain-circle": {
        "view": {"target": [-0.00068, 1.613, 0.014], "radius": 0.102, "yaw": 0.066, "pitch": -1.08},
        "layers": {},
        "mask": {"cerebral arteries": 1},
        "arterialView": 2,
    },
    "skull": {"layers": {}, "mask": {"skull": 1}},
    "eye": {
        "view": {"target": [0.0294, 1.596, 0.062], "radius": 0.049, "yaw": 0.20, "pitch": 0.075, "fovDeg": 35},
        "layers": {"nervous": 1},
    },
    "lungs": {
        "view": {"target": [0, 1.33, 0.015], "radius": 0.451, "yaw": -0.26, "pitch": 0.06},
        "lung": "surface",
        "layers": {"organs": 1},
    },
    "respiratory": {
        "view": {"target": [0, 1.35, 0.012], "radius": 0.508, "yaw": -0.21, "pitch": 0.13},
        "layers": {},
    },
    "digestion": {"gut": "tract", "layers": {}},
    "valve": {
        "view": {"target": [0.028, 1.298, 0.04], "radius": 0.225, "yaw": 0.03, "pitch": 0.04},
        "plane": [0, 0, -1, 0.036],
        "onlyHeart": True,
        "layers": {"organs": 1, "vasculature": 1},
    },
}

for mode in ("oral", "upper", "stomach", "small", "colon", "mesentery", "pancreas", "abdomen"):
    VIEWS["gut-" + mode] = {"gut": mode, "layers": {}}

for mode in (
    "four-chamber", "short-axis", "left-outflow", "right-outflow", "chambers", "valves",
    "mitral", "tricuspid", "aortic-valve", "pulmonary-valve", "coronary", "arteries", "veins",
):
    VIEWS["heart-" + mode] = {"cardiac": mode, "layers": {}}

for region in ("chest", "abdomen", "forearm", "hand", "knee", "foot"):
    VIEWS["vessels-" + region] = {
        "region": region,
        "layers": {"skin": 0.85, "vasculature": 1},
        "mask": {"heart": 1, "coronary": 1, "hair": 0},
    }


for mode in (
    "lobes", "central", "insula", "hemispheres", "coronal", "white-matter",
    "ventricles", "plexus", "basal", "limbic", "diencephalon", "optic", "stem",
    "tectum", "cerebellum", "arbor", "tentorium",
):
    VIEWS["brain-" + mode] = {"neural": True, "layers": {}}


for area in (
    "chest", "scapula", "shoulder", "upper", "elbow", "forearm", "hand",
    "hip", "thigh", "knee", "calf", "ankle", "foot",
):
    VIEWS["muscles-" + area] = {"area": area, "layers": {}}


for detail in (
    "barrier", "capillaries", "sebum", "root", "bulb", "cuticle",
    "duct", "coil", "coil-section", "vessels", "pressure", "lobules",
):
    VIEWS["skin-" + detail] = {"study": True, "layers": VIEWS["skin"]["layers"]}


for mode in (
    "split", "inside", "carina", "tree", "arteries", "veins", "vessels", "posterior",
    "hilum", "section", "coronal", "axial", "sagittal", "right-hilum",
):
    VIEWS["lungs-" + mode] = {"lung": mode, "layers": {}}


for mode in (
    "interior", "right", "compare", "layers", "capsule", "columns", "hilum", "pyramids",
    "left-pyramids", "right-pyramids", "pyramid", "papilla", "lower", "upper", "short-axis",
):
    VIEWS["kidney-" + mode] = {"renal": True, "layers": {"organs": 1}}


# Render the tall navigator last so prior square crops remain unchanged.
VIEWS["spine"] = {"layers": {}, "mask": {"spine": 1, "discs": 1}}
VIEWS["spine-map"] = {"layers": {}, "mask": {"spine": 1, "discs": 1}}


def chapter_images(assets, data):
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=shutil.which("chromium") or shutil.which("google-chrome"),
            args=[
                "--enable-webgl",
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
            ],
        )
        page = browser.new_page(viewport={"width": 184, "height": 184})
        page.route("**/*", lambda route: route.abort())
        page.set_content(
            "<!DOCTYPE html><style>*{margin:0}canvas{display:block;width:100%;height:100vh}</style><canvas></canvas>"
        )
        for name in ["math", "gl_pbr", "atlas_data", "skin_model", "atlas_renderer", "studio_locale", "anatomy_book"]:
            source = (
                data if name == "atlas_data" else (assets / f"hwm_{name}.js").read_text(encoding="utf-8")
            )
            page.add_script_tag(content=source)
        images = page.evaluate(
            """(views) => {
            const { Math: math, PBR, AtlasRenderer, AnatomyBook } = window.HWMStudio;
            const canvas = document.querySelector("canvas");
            const renderer = new PBR.PBRRenderer(canvas);
            if (!renderer.webgl2) throw Error("A WebGL 2 implementation is required");
            const atlas = AtlasRenderer.referenceRenderer(renderer);
            const camera = new math.OrbitCamera({target:[0,.86,0],radius:2.68,yaw:0,pitch:0});
            camera.minRadius = .0001;
            const images = {};
            for(const [key,options] of Object.entries(views)) {
                if(options.study&&key!=="skin"){
                    const {axis,pose}=AnatomyBook.skinDetail(key);
                    options.view=AnatomyBook.skinView(key);
                    if(axis!==null){
                        options.plane=[0,0,0,pose.target[axis]];
                        options.plane[axis]=-1;
                    }
                }
                if(options.lung){
                    const study=AnatomyBook.lungStudy(options.lung);
                    options.mask=AnatomyBook.lungMask(study.key,atlas.lungs.parts);
                    if(study.key!=="surface")options.view=AnatomyBook.lungView(study.key);
                    if(study.key==="split")options.spread=1;
                    if(study.axis!==undefined){
                        const {axis,depth}=study;
                        const {min,max}=atlas.lungs.bounds;
                        options.plane=[0,0,0,min[axis]+(max[axis]-min[axis])*depth/100];
                        options.plane[axis]=-1;
                        if(study.blood)options.view.target[axis]=options.plane[3];
                    }
                }
                if(options.region)options.view=AnatomyBook.vascularView(options.region);
                if(options.area){
                    const key=AnatomyBook.muscleKey(options.area,false,"surface");
                    const study=AnatomyBook.muscleStudy(key);
                    options.view=AnatomyBook.muscleView(key);
                    options.include=study.include;
                    options.mask=Object.fromEntries(study.groups.map(name=>[name,1]));
                }
                if(key==="brain-section"){
                    options.mask=views.brain.mask;
                    options.plane=[-1,0,0,AnatomyBook.brainStudy("brain-arbor").middle];
                }
                if(options.renal){
                    const study=AnatomyBook.renalStudy(key);
                    options.view=AnatomyBook.renalView(key,1);
                    options.plane=AnatomyBook.studyPlane(study);
                    options.include=study.include;
                    options.guide=study.outline;
                    options.boneOffset=study.offset;
                    options.boneSpread=1;
                }
                if(options.neural){
                    const study=AnatomyBook.brainStudy(key);
                    options.view=AnatomyBook.neuralView(key,1.15);
                    options.include=study.include;
                    options.guide=study.outline;
                    options.neuralColors=study.colors;
                    options.boneOffset=study.offset;
                    options.boneSpread=1;
                    options.mask=Object.fromEntries(study.groups.map(name=>[name,1]));
                    const {axis}=study;
                    if(axis!==undefined){
                        const members=atlas.parts.filter(study.include);
                        const lo=Math.min(...members.map(p=>p.bounds.min[axis]));
                        const hi=Math.max(...members.map(p=>p.bounds.max[axis]));
                        options.plane=[0,0,0,study.middle??(lo+hi)*.5];
                        options.plane[axis]=-1;
                    }
                }
                if(options.cardiac){
                    const study=AnatomyBook.cardiacStudy(key);
                    options.view=AnatomyBook.heartView(key);
                    options.include=study.include;
                    options.guide=study.outline;
                    options.chamberCasts=key==="heart-chambers";
                    options.mask=Object.fromEntries(study.groups.map(name=>[name,1]));
                    options.plane=AnatomyBook.heartPlane(key);
                }
                if(options.gut){
                    const study=AnatomyBook.gutStudy("gut_"+options.gut);
                    options.view=AnatomyBook.gutView(study.key);
                    options.include=study.include;
                    options.mask=Object.fromEntries(study.groups.map(name=>[name,1]));
                    if(options.gut==="oral")options.plane=[-1,0,0,-.0028];
                    if(options.gut==="stomach")options.plane=[0,0,-1,.064];
                }
                if(key==="spine"){
                    options.view=AnatomyBook.spineView(atlas,"column_L4");
                    options.include=AnatomyBook.spineStudy("column_L4").include;
                }
                if(key==="spine-map"){
                    canvas.style.height="640px";
                    options.view=AnatomyBook.spineMap;
                    options.include=AnatomyBook.spineStudy("column_all").include;
                }
                if(key==="skull"){
                    options.view=AnatomyBook.skullView("skull_surface");
                    options.include=AnatomyBook.skullStudy("skull_surface").include;
                }
                if(key==="eye")options.include=AnatomyBook.eyeStudy("eye_globe").include;
                if(key==="respiratory"){
                    const {groups,include}=AnatomyBook.airwayStudy("airways");
                    options.include=include;
                    options.mask=Object.fromEntries(groups.map(name=>[name,1]));
                }
                camera.near=options.view.radius*.01;
                camera.flyTo(options.view,0);
                atlas.render(camera,options);
                if (renderer.gl.getError() || !renderer.getDiagnostics().triangleCount)
                    throw Error("Rendering failed for "+key);
                images[key]=canvas.toDataURL("image/webp",.94);
            }
            return images;
        }""",
            VIEWS,
        )
        browser.close()
    if images.keys() != VIEWS.keys() or any(
        not image.startswith("data:image/webp;base64,") for image in images.values()
    ):
        raise ValueError("Missing chapter thumbnails")
    return images
