
// =============================================
// RAWAL LAKE WEB GIS APPLICATION
// Corrected Raster Rendering and Popups
// =============================================

const $ = id => document.getElementById(id);

const DATA = "data/";

const rasters = {};
const layers = {};

let studyBounds = null;

const classNames = [
    "Non-vegetated Land",
    "Sparse Vegetation",
    "Moderate Vegetation",
    "Dense Vegetation"
];

const classColors = [
    "#a52a2a",
    "#ffff00",
    "#90ee90",
    "#006400"
];

const chartColors = [
    ...classColors,
    "#0000ff"
];


// =============================================
// 1. INITIALIZE MAP
// =============================================

const map = L.map("map", {
    center: [33.700, 73.125],
    zoom: 13,
    minZoom: 5,
    maxZoom: 19
});


// =============================================
// 2. BASEMAPS
// =============================================

const basemaps = {

    satellite: L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        {
            attribution: "Tiles &copy; Esri and imagery contributors",
            maxZoom: 19
        }
    ),

    streets: L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19
        }
    ),

    terrain: L.tileLayer(
        "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
        {
            attribution: "OpenStreetMap contributors, SRTM | OpenTopoMap (CC-BY-SA)",
            maxNativeZoom: 17,
            maxZoom: 19
        }
    ),


};

let activeBasemap = basemaps.satellite;

activeBasemap.addTo(map);

$("basemapSelect").addEventListener("change", function () {

    map.removeLayer(activeBasemap);

    activeBasemap = basemaps[this.value];

    activeBasemap.addTo(map);

    activeBasemap.bringToBack();

});

L.control.scale({
    position: "bottomleft",
    metric: true,
    imperial: false
}).addTo(map);


// =============================================
// 3. CREATE INDEPENDENT MAP PANES
// =============================================

const panes = {

    trueColorPane: 410,
    ndviPane: 420,
    ndwiPane: 430,
    vegetationPane: 440,
    waterPane: 450,
    boundaryPane: 460

};

Object.entries(panes).forEach(([name, zIndex]) => {

    map.createPane(name);

    const pane = map.getPane(name);

    pane.style.zIndex = zIndex;

    pane.style.pointerEvents = "none";

});


// =============================================
// 4. FETCH DATA FILES
// =============================================

async function fetchFile(filename) {

    const response = await fetch(DATA + filename);

    if (!response.ok) {

        throw new Error(
            "Unable to load: " + filename
        );

    }

    return response;

}


// =============================================
// 5. LOAD STUDY AREA BOUNDARY
// =============================================

async function loadBoundary() {

    const response = await fetchFile(
        "Rawal_Lake_Boundary.geojson"
    );

    const geojson = await response.json();

    layers.boundary = L.geoJSON(geojson, {

        pane: "boundaryPane",

        interactive: false,

        style: {

            color: "#2dd4bf",
            weight: 2,
            fillOpacity: 0,
            dashArray: "7,5"

        }

    });

    studyBounds = layers.boundary.getBounds();

    map.fitBounds(studyBounds, {
        padding: [20, 20]
    });

}


// =============================================
// 6. VALIDATE RASTER PIXEL VALUES
// =============================================

function validValue(value, raster) {

    return value !== null &&
        value !== undefined &&
        Number.isFinite(value) &&
        value !== raster.noDataValue;

}

function validIndex(value, raster) {

    return validValue(value, raster) &&
        value >= -1 &&
        value <= 1;

}


// =============================================
// 7. COLOR FUNCTIONS
// =============================================

function hexToRgb(hex) {

    hex = hex.replace("#", "");

    return [

        parseInt(hex.substring(0, 2), 16),
        parseInt(hex.substring(2, 4), 16),
        parseInt(hex.substring(4, 6), 16)

    ];

}


function gradientColor(value, colors) {

    const normalized = Math.max(
        0,
        Math.min(1, (value + 1) / 2)
    );

    const position =
        normalized * (colors.length - 1);

    const index = Math.min(
        Math.floor(position),
        colors.length - 2
    );

    const fraction = position - index;

    const first = colors[index];
    const second = colors[index + 1];

    return first.map((channel, i) =>

        Math.round(
            channel +
            (second[i] - channel) * fraction
        )

    );

}


function ndviColor(value) {

    return gradientColor(value, [

        [0, 0, 255],
        [165, 42, 42],
        [255, 255, 0],
        [144, 238, 144],
        [0, 100, 0]

    ]);

}


function ndwiColor(value) {

    return gradientColor(value, [

        [165, 42, 42],
        [255, 255, 255],
        [0, 0, 255]

    ]);

}


// =============================================
// 8. EXTRACT PIXEL VALUES BY LOCATION
// =============================================

function getPixelValue(key, lat, lng) {

    const raster = rasters[key];

    if (!raster || !raster.values) {

        return null;

    }

    if (

        lng < raster.xmin ||
        lng >= raster.xmax ||
        lat <= raster.ymin ||
        lat > raster.ymax

    ) {

        return null;

    }

    const column = Math.floor(

        (lng - raster.xmin) /
        Math.abs(raster.pixelWidth)

    );

    const row = Math.floor(

        (raster.ymax - lat) /
        Math.abs(raster.pixelHeight)

    );

    if (

        row < 0 ||
        row >= raster.height ||
        column < 0 ||
        column >= raster.width

    ) {

        return null;

    }

    const value = raster.values[0][row][column];

    return validValue(value, raster)
        ? value
        : null;

}


// =============================================
// 9. INDEPENDENT RASTER COLORING
// =============================================

function getRasterColor(key, raster, row, col) {

    const value = raster.values[0][row][col];

    if (!validValue(value, raster)) {

        return null;

    }

    // TRUE COLOR

    if (key === "trueColor") {

        const red = raster.values[0][row][col];
        const green = raster.values[1][row][col];
        const blue = raster.values[2][row][col];

        if (![red, green, blue].every(
            v => validValue(v, raster)
        )) {

            return null;

        }

        return [red, green, blue];

    }

    // NDVI

    if (key === "ndvi") {

        return validIndex(value, raster)
            ? ndviColor(value)
            : null;

    }

    // NDWI

    if (key === "ndwi") {

        return validIndex(value, raster)
            ? ndwiColor(value)
            : null;

    }

    // WATER BODIES

    if (key === "water") {

        return value === 1
            ? [0, 0, 255]
            : null;

    }

    // VEGETATION CLASSIFICATION

    if (key === "vegetation") {

        const lat = raster.ymax -
            (row + 0.5) * Math.abs(raster.pixelHeight);

        const lng = raster.xmin +
            (col + 0.5) * Math.abs(raster.pixelWidth);

        // Keep water transparent in vegetation layer.

        if (getPixelValue("water", lat, lng) === 1) {

            return null;

        }

        if (

            Number.isInteger(value) &&
            value >= 0 &&
            value <= 3

        ) {

            return hexToRgb(classColors[value]);

        }

    }

    return null;

}


// =============================================
// 10. LOAD GEOTIFF DATA
// =============================================

async function loadRasterData(key, filename) {

    const response = await fetchFile(filename);

    const buffer = await response.arrayBuffer();

    const raster = await parseGeoraster(buffer);

    if (Number(raster.projection) !== 4326) {

        throw new Error(
            filename + " must use EPSG:4326."
        );

    }

    if (!raster.values) {

        throw new Error(
            "Pixel values unavailable: " + filename
        );

    }

    const expectedBands =
        key === "trueColor" ? 3 : 1;

    if (raster.numberOfRasters !== expectedBands) {

        throw new Error(
            "Unexpected band count: " + filename
        );

    }

    rasters[key] = raster;

    console.log("Raster loaded:", filename, {

        bands: raster.numberOfRasters,
        width: raster.width,
        height: raster.height,
        minimum: raster.mins,
        maximum: raster.maxs,
        projection: raster.projection

    });

}


// =============================================
// 11. CREATE INDEPENDENT RASTER IMAGE
// =============================================

function mercatorY(latitude) {

    const radians = latitude * Math.PI / 180;

    return Math.log(
        Math.tan(Math.PI / 4 + radians / 2)
    );

}


function inverseMercatorY(y) {

    return (

        2 * Math.atan(Math.exp(y)) -
        Math.PI / 2

    ) * 180 / Math.PI;

}


function createRasterImage(key) {

    const raster = rasters[key];

    const canvas = document.createElement("canvas");

    canvas.width = raster.width;
    canvas.height = raster.height;

    const ctx = canvas.getContext("2d");

    const image = ctx.createImageData(

        canvas.width,
        canvas.height

    );

    const north = mercatorY(raster.ymax);
    const south = mercatorY(raster.ymin);

    for (let y = 0; y < canvas.height; y++) {

        // Align raster rows with Leaflet Web Mercator.

        const projectedY = north -
            ((y + 0.5) / canvas.height) *
            (north - south);

        const latitude = inverseMercatorY(projectedY);

        const sourceRow = Math.max(

            0,

            Math.min(

                raster.height - 1,

                Math.floor(

                    (raster.ymax - latitude) /
                    Math.abs(raster.pixelHeight)

                )

            )

        );

        for (let x = 0; x < canvas.width; x++) {

            const index =
                (y * canvas.width + x) * 4;

            const color = getRasterColor(

                key,
                raster,
                sourceRow,
                x

            );

            if (color) {

                image.data[index] = color[0];
                image.data[index + 1] = color[1];
                image.data[index + 2] = color[2];
                image.data[index + 3] = 255;

            } else {

                image.data[index + 3] = 0;

            }

        }

    }

    ctx.putImageData(image, 0, 0);

    return canvas.toDataURL("image/png");

}


// =============================================
// 12. CREATE LEAFLET IMAGE OVERLAYS
// =============================================

function createRasterLayer(key, pane) {

    const raster = rasters[key];

    const imageURL = createRasterImage(key);

    const bounds = [

        [raster.ymin, raster.xmin],
        [raster.ymax, raster.xmax]

    ];

    layers[key] = L.imageOverlay(

        imageURL,

        bounds,

        {

            pane: pane,

            opacity:
                Number($("opacitySlider").value) / 100,

            interactive: false,

            className: "raster-" + key

        }

    );

    layers[key].on("add", function () {

        const element = this.getElement();

        if (element) {

            element.style.imageRendering = "pixelated";

            element.style.pointerEvents = "none";

        }

    });

    console.log("Independent overlay created:", key);

}


// =============================================
// 13. RASTER CONFIGURATION
// =============================================

const rasterConfig = [

    {
        key: "trueColor",
        file: "Rawal_Lake_True_Color.tif",
        pane: "trueColorPane",
        control: "trueColorLayer"
    },

    {
        key: "ndvi",
        file: "Rawal_Lake_NDVI.tif",
        pane: "ndviPane",
        control: "ndviLayer"
    },

    {
        key: "ndwi",
        file: "Rawal_Lake_NDWI.tif",
        pane: "ndwiPane",
        control: "ndwiLayer"
    },

    {
        key: "water",
        file: "Rawal_Lake_Water_Bodies.tif",
        pane: "waterPane",
        control: "waterLayer"
    },

    {
        key: "vegetation",
        file: "Rawal_Lake_Vegetation.tif",
        pane: "vegetationPane",
        control: "vegetationLayer"
    }

];


// =============================================
// 14. LAYER CONTROLS
// =============================================

const layerControls = {

    boundaryLayer: "boundary",
    trueColorLayer: "trueColor",
    ndviLayer: "ndvi",
    ndwiLayer: "ndwi",
    waterLayer: "water",
    vegetationLayer: "vegetation"

};


function synchronizeLayers() {

    Object.entries(layerControls).forEach(

        ([id, key]) => {

            const layer = layers[key];

            if (!layer) return;

            if ($(id).checked) {

                if (!map.hasLayer(layer)) {

                    layer.addTo(map);

                }

            } else {

                if (map.hasLayer(layer)) {

                    map.removeLayer(layer);

                }

            }

        }

    );

    updateLegend();

}


Object.keys(layerControls).forEach(id => {

    $(id).addEventListener("change", function () {

        if (this.checked) {

            // Display individual index layers separately.

            const individualLayers = [

                "trueColorLayer",
                "ndviLayer",
                "ndwiLayer"

            ];

            const thematicLayers = [

                "waterLayer",
                "vegetationLayer"

            ];

            if (individualLayers.includes(id)) {

                [
                    ...individualLayers,
                    ...thematicLayers

                ].forEach(otherId => {

                    if (otherId !== id) {

                        $(otherId).checked = false;

                    }

                });

            }

            // Water and vegetation may appear together.

            if (thematicLayers.includes(id)) {

                individualLayers.forEach(otherId => {

                    $(otherId).checked = false;

                });

            }

        }

        synchronizeLayers();

    });

});


// =============================================
// 15. OPACITY CONTROL
// =============================================

$("opacitySlider").addEventListener("input", function () {

    const opacity = Number(this.value) / 100;

    $("opacityValue").textContent =
        this.value + "%";

    Object.entries(layers).forEach(([key, layer]) => {

        if (key !== "boundary" && layer.setOpacity) {

            layer.setOpacity(opacity);

        }

    });

});


// =============================================
// 16. DYNAMIC MAP LEGEND
// =============================================

function legendItem(color, name) {

    return `

        <div class="legend-item">

            <span class="legend-color"
                style="background:${color}">
            </span>

            ${name}

        </div>

    `;

}


function isVisible(key) {

    return layers[key] &&
        map.hasLayer(layers[key]);

}


function updateLegend() {

    let content = "";

    // Water legend

    if (isVisible("water")) {

        content += legendItem(
            "#0000ff",
            "Water Bodies"
        );

    }

    // Vegetation legend

    if (isVisible("vegetation")) {

        for (let i = 3; i >= 0; i--) {

            content += legendItem(

                classColors[i],
                classNames[i]

            );

        }

    }

    // NDVI legend

    if (isVisible("ndvi")) {

        content += `

            <strong>NDVI</strong>

            <div class="legend-gradient"
                style="background:linear-gradient(
                    to right,
                    blue,
                    brown,
                    yellow,
                    lightgreen,
                    darkgreen
                )">
            </div>

            <div class="legend-labels">
                <span>-1</span>
                <span>0</span>
                <span>+1</span>
            </div>

            <p style="font-size:10px;margin-top:8px">
                Higher values indicate greater vegetation
                greenness.
            </p>

        `;

    }

    // NDWI legend

    if (isVisible("ndwi")) {

        content += `

            <strong>NDWI</strong>

            <div class="legend-gradient"
                style="background:linear-gradient(
                    to right,
                    brown,
                    white,
                    blue
                )">
            </div>

            <div class="legend-labels">
                <span>-1</span>
                <span>0</span>
                <span>+1</span>
            </div>

            <p style="font-size:10px;margin-top:8px">
                Positive values indicate potential water.
            </p>

        `;

    }

    // True-color legend

    if (isVisible("trueColor")) {

        content += `

            <strong>True-Color Imagery</strong>

            <p style="font-size:11px;margin-top:8px">
                Sentinel-2 RGB composite
            </p>

            <p style="font-size:10px">
                Bands B4, B3 and B2
            </p>

        `;

    }

    // Boundary legend

    if (isVisible("boundary")) {

        content += legendItem(

            "#2dd4bf",
            "Study Area Boundary"

        );

    }

    $("legendContent").innerHTML =

        content || "No thematic layer selected.";

}


// =============================================
// 17. LOAD ACTUAL GEE AREA STATISTICS
// =============================================

async function loadStatistics() {

    const response = await fetchFile(

        "Rawal_Lake_Area_Statistics.csv"

    );

    const csv = await response.text();

    const rows = csv

        .replace(/^\uFEFF/, "")

        .trim()

        .split(/\r?\n/)

        .map(row =>

            row.split(",").map(value =>

                value.trim().replace(/^"|"$/g, "")

            )

        );

    const headers = rows.shift();

    const categoryIndex =
        headers.indexOf("Category");

    const areaIndex =
        headers.indexOf("Area_km2");

    if (categoryIndex === -1 || areaIndex === -1) {

        throw new Error("Invalid CSV column names.");

    }

    const stats = {};

    rows.forEach(row => {

        const category = row[categoryIndex];

        const area = row[areaIndex];

        if (category && area !== undefined && area !== "") {

            stats[category] = Number(area);

        }

    });

    const labels = [

        ...classNames,
        "Water Bodies"

    ];

    const values = labels.map(label => {

        const value = stats[label];

        if (!Number.isFinite(value) || value < 0) {

            throw new Error(
                "Invalid statistic: " + label
            );

        }

        return value;

    });

    const water = values[4];

    const vegetation =
        values[1] + values[2] + values[3];

    const land = values[0];

    const total = water + vegetation + land;

    $("studyArea").textContent = total.toFixed(2);

    $("studyArea").title =
        "Total classified area, excluding missing pixels";

    $("waterArea").textContent = water.toFixed(2);

    $("vegetationArea").textContent =
        vegetation.toFixed(2);

    $("landArea").textContent = land.toFixed(2);

    createCharts(labels, values);

}


// =============================================
// 18. STATISTICAL CHARTS
// =============================================

function createCharts(labels, values) {

    Chart.defaults.color = "#94aabd";

    Chart.defaults.font.family = "Inter, Arial";

    // BAR CHART

    new Chart($("areaChart"), {

        type: "bar",

        data: {

            labels: [

                "Non-veg.",
                "Sparse",
                "Moderate",
                "Dense",
                "Water"

            ],

            datasets: [{

                label: "Area (km²)",
                data: values,
                backgroundColor: chartColors,
                borderRadius: 4

            }]

        },

        options: {

            responsive: true,

            maintainAspectRatio: false,

            plugins: {

                legend: {
                    display: false
                },

                title: {

                    display: true,
                    text: "Area by Category (km²)"

                }

            },

            scales: {

                x: {

                    ticks: {
                        font: { size: 9 }
                    },

                    grid: {
                        display: false
                    }

                },

                y: {

                    beginAtZero: true,

                    grid: {
                        color: "#2b4357"
                    }

                }

            }

        }

    });


    // DOUGHNUT CHART

    new Chart($("pieChart"), {

        type: "doughnut",

        data: {

            labels: labels,

            datasets: [{

                data: values,
                backgroundColor: chartColors,
                borderWidth: 1,
                borderColor: "#112438"

            }]

        },

        options: {

            responsive: true,

            maintainAspectRatio: false,

            plugins: {

                legend: {

                    position: "bottom",

                    labels: {

                        boxWidth: 10,
                        font: { size: 9 }

                    }

                },

                title: {

                    display: true,
                    text: "Water and Vegetation Distribution"

                },

                tooltip: {

                    callbacks: {

                        label: function (context) {

                            const total = values.reduce(

                                (a, b) => a + b, 0

                            );

                            const percentage = total > 0

                                ? context.raw / total * 100

                                : 0;

                            return context.label + ": " +

                                context.raw.toFixed(2) +

                                " km² (" +

                                percentage.toFixed(1) +

                                "%)";

                        }

                    }

                }

            }

        }

    });

}


// =============================================
// 19. INTERACTIVE LOCATION POPUPS
// =============================================

function popupRow(label, value) {

    return `

        <div class="popup-row">

            <span>${label}</span>

            <strong>${value}</strong>

        </div>

    `;

}


map.on("click", function (event) {

    const lat = event.latlng.lat;
    const lng = event.latlng.lng;

    console.log("Map clicked:", lat, lng);

    // Outside study area

    if (

        studyBounds &&
        !studyBounds.contains(event.latlng)

    ) {

        L.popup()

            .setLatLng(event.latlng)

            .setContent(

                "<strong>Outside Study Area</strong>" +

                "<p>No GEE analysis data available here.</p>"

            )

            .openOn(map);

        return;

    }

    // Read original raster pixel values.

    const rawNDVI = getPixelValue("ndvi", lat, lng);

    const rawNDWI = getPixelValue("ndwi", lat, lng);

    const ndvi = rawNDVI !== null &&
        rawNDVI >= -1 && rawNDVI <= 1
        ? rawNDVI : null;

    const ndwi = rawNDWI !== null &&
        rawNDWI >= -1 && rawNDWI <= 1
        ? rawNDWI : null;

    const water = getPixelValue("water", lat, lng);

    const vegetation = getPixelValue(

        "vegetation", lat, lng

    );

    let category = "No data";

    let categoryColor = "#94aabd";

    let waterPresence = "Unknown";

    let vegetationDensity = "No data";

    if (water === 1) {

        category = "Water Body";

        categoryColor = "#38bdf8";

        waterPresence = "Yes";

        vegetationDensity = "Not applicable";

    } else if (water === 0) {

        waterPresence = "No";

        if (

            vegetation !== null &&
            Number.isInteger(vegetation) &&
            vegetation >= 0 &&
            vegetation <= 3

        ) {

            category = classNames[vegetation];

            categoryColor = classColors[vegetation];

            vegetationDensity = [

                "Non-vegetated",
                "Sparse",
                "Moderate",
                "Dense"

            ][vegetation];

        }

    }

    const ndviText = ndvi !== null

        ? ndvi.toFixed(4)

        : "No data";

    const ndwiText = ndwi !== null

        ? ndwi.toFixed(4)

        : "No data";

    const popup = `

        <div class="popup-title">

            Location Analysis

        </div>

        <div style="

            background:#203c50;
            padding:12px;
            border-radius:7px;
            margin-bottom:10px;

        ">

            <div style="

                font-size:10px;
                color:#94aabd;

            ">

                Land Category

            </div>

            <strong style="

                color:${categoryColor};
                font-size:15px;

            ">

                ${category}

            </strong>

        </div>

        ${popupRow("Latitude", lat.toFixed(5) + "°")}

        ${popupRow("Longitude", lng.toFixed(5) + "°")}

        ${popupRow("NDVI", ndviText)}

        ${popupRow("NDWI", ndwiText)}

        ${popupRow("Water Presence", waterPresence)}

        ${popupRow("Vegetation Density", vegetationDensity)}

        <p style="

            font-size:10px;
            color:#94aabd;
            margin-top:10px;

        ">

            Source: Sentinel-2 / Google Earth Engine

            <br>

            September – November 2026

        </p>

    `;

    L.popup({

        maxWidth: 320,
        minWidth: 220,
        autoPan: true,
        closeButton: true

    })

        .setLatLng(event.latlng)

        .setContent(popup)

        .openOn(map);

});


// =============================================
// 20. LIVE COORDINATES DISPLAY
// =============================================

map.on("mousemove", function (event) {

    $("coordinates").textContent =

        "Latitude: " +

        event.latlng.lat.toFixed(5) +

        " | Longitude: " +

        event.latlng.lng.toFixed(5);

});


// =============================================
// 21. RESET MAP VIEW
// =============================================

$("resetView").addEventListener("click", function () {

    if (studyBounds) {

        map.fitBounds(studyBounds, {

            padding: [20, 20]

        });

    } else {

        map.setView([33.700, 73.125], 13);

    }

    map.closePopup();

});


// =============================================
// 22. SIDEBAR CONTROL
// =============================================

$("toggleSidebar").addEventListener("click", function () {

    $("sidebar").classList.toggle("hidden");

    setTimeout(() => {

        map.invalidateSize();

    }, 100);

});

if (window.innerWidth <= 768) {

    $("sidebar").classList.add("hidden");

}


// =============================================
// 23. FULLSCREEN CONTROL
// =============================================

$("fullscreenBtn").addEventListener("click", async function () {

    try {

        if (!document.fullscreenElement) {

            await document.querySelector(

                ".app-container"

            ).requestFullscreen();

        } else {

            await document.exitFullscreen();

        }

    } catch (error) {

        console.error(error);

        alert("Fullscreen is not available.");

    }

});

document.addEventListener("fullscreenchange", function () {

    $("fullscreenBtn").textContent =

        document.fullscreenElement

            ? "Exit Fullscreen"

            : "Fullscreen";

    setTimeout(() => {

        map.invalidateSize();

    }, 100);

});

window.addEventListener("resize", function () {

    map.invalidateSize();

});


// =============================================
// 24. RASTER DIAGNOSTICS
// =============================================

window.checkRasters = function () {

    console.table(

        Object.entries(rasters).map(([name, raster]) => ({

            Layer: name,

            Bands: raster.numberOfRasters,

            Minimum: raster.mins?.join(", "),

            Maximum: raster.maxs?.join(", "),

            Width: raster.width,

            Height: raster.height,

            CRS: raster.projection,

            NoData: raster.noDataValue

        }))

    );

};


// =============================================
// 25. INITIALIZE COMPLETE APPLICATION
// =============================================

async function initializeApp() {

    const errors = [];

    try {

        await loadBoundary();

    } catch (error) {

        console.error(error);

        errors.push(error.message);

        $("boundaryLayer").checked = false;

        $("boundaryLayer").disabled = true;

    }

    // Load original GeoTIFF data independently.

    const results = await Promise.allSettled(

        rasterConfig.map(config =>

            loadRasterData(

                config.key,
                config.file

            )

        )

    );

    results.forEach((result, index) => {

        if (result.status === "rejected") {

            const config = rasterConfig[index];

            console.error(config.file, result.reason);

            errors.push(config.file);

            $(config.control).checked = false;

            $(config.control).disabled = true;

        }

    });

    // Render each raster independently.

    rasterConfig.forEach(config => {

        if (rasters[config.key]) {

            try {

                createRasterLayer(

                    config.key,
                    config.pane

                );

            } catch (error) {

                console.error(error);

                errors.push(config.file);

                $(config.control).checked = false;

                $(config.control).disabled = true;

            }

        }

    });

    // Use raster bounds if boundary failed to load.

    if (!studyBounds && rasters.ndvi) {

        const raster = rasters.ndvi;

        studyBounds = L.latLngBounds(

            [raster.ymin, raster.xmin],

            [raster.ymax, raster.xmax]

        );

        map.fitBounds(studyBounds);

    }

    // Default thematic map.

    $("trueColorLayer").checked = false;

    $("ndviLayer").checked = false;

    $("ndwiLayer").checked = false;

    $("waterLayer").checked = Boolean(layers.water);

    $("vegetationLayer").checked =
        Boolean(layers.vegetation);

    $("boundaryLayer").checked =
        Boolean(layers.boundary);

    synchronizeLayers();

    // Load statistics and charts.

    try {

        await loadStatistics();

    } catch (error) {

        console.error(error);

        errors.push(error.message);

    }

    $("loading").classList.add("hidden");

    map.invalidateSize();

    checkRasters();

    if (errors.length > 0) {

        alert(

            "Some data could not be loaded:\n\n" +

            errors.join("\n") +

            "\n\nCheck the browser console."

        );

    } else {

        console.log(

            "Rawal Lake Web GIS loaded successfully."

        );

    }

}

initializeApp();
