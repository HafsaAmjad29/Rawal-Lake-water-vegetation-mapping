Map.setCenter(73.125, 33.700, 13);
Map.setOptions('SATELLITE');
// STEP 1: Study Area

Map.centerObject(rawalLake, 13);

Map.addLayer(rawalLake, {color: 'yellow'}, 
             'Study Area', false);

print('Study Area (km²):',
      rawalLake.area(1).divide(1000000));
      // STEP 2: Satellite Imagery Selection

var sentinel = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(rawalLake)
    .filterDate('2026-09-01', '2026-12-01')
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 10));

print('Sentinel-2 Image Collection:', sentinel);

print('Total Images:', sentinel.size());
// STEP 3: Cloud Masking

function maskClouds(image) {
    var scl = image.select('SCL');

    var mask = scl.eq(4)
        .or(scl.eq(5))
        .or(scl.eq(6))
        .or(scl.eq(7));

    return image.updateMask(mask)
        .divide(10000)
        .copyProperties(image, ['system:time_start']);
}

var sentinelMasked = sentinel.map(maskClouds);

print('Cloud Masked Collection:', sentinelMasked);
// STEP 4: Median Composite and Clipping

var composite = sentinelMasked.median()
    .clip(rawalLake);

print('Median Composite:', composite);

print('Available Bands:', composite.bandNames());
// STEP 5: True-Color Visualization

var rgbVis = {
    bands: ['B4', 'B3', 'B2'],
    min: 0,
    max: 0.3
};

Map.addLayer(composite, rgbVis, 'True Color Image');
// STEP 6: NDVI Calculation and Visualization

var ndvi = composite.normalizedDifference(['B8', 'B4'])
    .rename('NDVI');

var ndviVis = {
    min: -1,
    max: 1,
    palette: ['blue', 'brown', 'yellow', 
              'lightgreen', 'darkgreen']
};

Map.addLayer(ndvi, ndviVis, 'NDVI');

print('NDVI:', ndvi);
// STEP 7: NDWI Calculation and Visualization

var ndwi = composite.normalizedDifference(['B3', 'B8'])
    .rename('NDWI');

var ndwiVis = {
    min: -1,
    max: 1,
    palette: ['brown', 'white', 'blue']
};

Map.addLayer(ndwi, ndwiVis, 'NDWI');

print('NDWI:', ndwi);
// STEP 8: Water Body Extraction

var water = ndwi.gt(0).rename('Water');

Map.addLayer(water.selfMask(),
    {palette: ['0000FF']},
    'Water Bodies');

print('Water Body Extraction:', water);
// STEP 9: Vegetation Classification

var vegetation = ndvi.expression(
    "(b('NDVI') < 0.2) ? 0" +
    ": (b('NDVI') < 0.4) ? 1" +
    ": (b('NDVI') < 0.6) ? 2" +
    ": 3"
).rename('Vegetation');

vegetation = vegetation.updateMask(water.eq(0));

var vegetationVis = {
    min: 0,
    max: 3,
    palette: ['a52a2a', 'ffff00', '90ee90', '006400']
};

Map.addLayer(vegetation, vegetationVis,
    'Vegetation Classification');

print('Vegetation Classification:', vegetation);
// STEP 10.1: Water Body Area

var pixelArea = ee.Image.pixelArea()
    .divide(1000000);

var waterArea = pixelArea.updateMask(water)
    .reduceRegion({
        reducer: ee.Reducer.sum(),
        geometry: rawalLake,
        scale: 10,
        maxPixels: 1e13
    });

print('Water Body Area (km²):', waterArea);
// STEP 10.2: Vegetation Class Areas

var classNames = [
    'Non-vegetated Land',
    'Sparse Vegetation',
    'Moderate Vegetation',
    'Dense Vegetation'
];

for (var i = 0; i < 4; i++) {

    var classArea = pixelArea
        .updateMask(vegetation.eq(i))
        .reduceRegion({
            reducer: ee.Reducer.sum(),
            geometry: rawalLake,
            scale: 10,
            maxPixels: 1e13
        });

    print(classNames[i] + ' Area (km²):',
        classArea.get('area'));
}
// STEP 10.3: Total Vegetation Area

var totalVegetation = pixelArea
    .updateMask(vegetation.gte(1))
    .reduceRegion({
        reducer: ee.Reducer.sum(),
        geometry: rawalLake,
        scale: 10,
        maxPixels: 1e13
    });

print('Total Vegetation Area (km²):',
    totalVegetation.get('area'));
    // STEP 11.1: Prepare Statistical Data

var categories = ee.List([
    'Water Bodies',
    'Non-vegetated Land',
    'Sparse Vegetation',
    'Moderate Vegetation',
    'Dense Vegetation'
]);

var combined = vegetation.unmask(4)
    .where(water.eq(1), 4)
    .updateMask(ndvi.mask().and(ndwi.mask()))
    .rename('Class');

var stats = ee.FeatureCollection(
    ee.List.sequence(0, 4).map(function(i) {
        i = ee.Number(i);

        var area = pixelArea
            .updateMask(combined.eq(i))
            .reduceRegion({
                reducer: ee.Reducer.sum(),
                geometry: rawalLake,
                scale: 10,
                maxPixels: 1e13
            });

        var names = ee.List([
            'Non-vegetated Land',
            'Sparse Vegetation',
            'Moderate Vegetation',
            'Dense Vegetation',
            'Water Bodies'
        ]);

        return ee.Feature(null, {
            'Category': names.get(i),
            'Area_km2': area.get('area', 0)
        });
    })
);

print('Area Statistics:', stats);
// STEP 11.2: Bar Chart

var barChart = ui.Chart.feature.byFeature(
    stats, 'Category', ['Area_km2']
)
.setChartType('ColumnChart')
.setOptions({
    title: 'Water and Vegetation Area - Rawal Lake',
    hAxis: {
        title: 'Land Categories'
    },
    vAxis: {
        title: 'Area (km²)'
    },
    colors: ['#2E8B57'],
    legend: {position: 'none'}
});

print(barChart);
// STEP 11.3: Pie Chart

var pieChart = ui.Chart.feature.byFeature(
    stats, 'Category', ['Area_km2']
)
.setChartType('PieChart')
.setOptions({
    title: 'Water and Vegetation Distribution',
    colors: [
        '#a52a2a',
        '#ffff00',
        '#90ee90',
        '#006400',
        '#0000ff'
    ],
    pieSliceText: 'percentage',
    is3D: false
});

print(pieChart);
// STEP 12.1: Study Area Export

Export.table.toDrive({
    collection: ee.FeatureCollection([
        ee.Feature(rawalLake)
    ]),
    description: 'Rawal_Lake_Boundary',
    folder: 'Rawal_Lake_WebGIS',
    fileFormat: 'GeoJSON'
});
// STEP 12.2: True Color Export

Export.image.toDrive({
    image: composite.visualize(rgbVis),
    description: 'Rawal_Lake_True_Color',
    folder: 'Rawal_Lake_WebGIS',
    region: rawalLake,
    scale: 20,
    crs: 'EPSG:4326',
    maxPixels: 1e13,
    fileFormat: 'GeoTIFF'
});
// STEP 12.3: NDVI Export

Export.image.toDrive({
    image: ndvi.toFloat(),
    description: 'Rawal_Lake_NDVI',
    folder: 'Rawal_Lake_WebGIS',
    region: rawalLake,
    scale: 20,
    crs: 'EPSG:4326',
    maxPixels: 1e13,
    fileFormat: 'GeoTIFF'
});
// STEP 12.4: NDWI Export

Export.image.toDrive({
    image: ndwi.toFloat(),
    description: 'Rawal_Lake_NDWI',
    folder: 'Rawal_Lake_WebGIS',
    region: rawalLake,
    scale: 20,
    crs: 'EPSG:4326',
    maxPixels: 1e13,
    fileFormat: 'GeoTIFF'
});
// STEP 12.5: Water Bodies Export

Export.image.toDrive({
    image: water.toByte(),
    description: 'Rawal_Lake_Water_Bodies',
    folder: 'Rawal_Lake_WebGIS',
    region: rawalLake,
    scale: 20,
    crs: 'EPSG:4326',
    maxPixels: 1e13,
    fileFormat: 'GeoTIFF'
});
// STEP 12.6: Vegetation Classification Export

Export.image.toDrive({
    image: vegetation.toByte(),
    description: 'Rawal_Lake_Vegetation',
    folder: 'Rawal_Lake_WebGIS',
    region: rawalLake,
    scale: 20,
    crs: 'EPSG:4326',
    maxPixels: 1e13,
    fileFormat: 'GeoTIFF'
});
// STEP 12.7: Area Statistics Export

Export.table.toDrive({
    collection: stats,
    description: 'Rawal_Lake_Area_Statistics',
    folder: 'Rawal_Lake_WebGIS',
    selectors: ['Category', 'Area_km2'],
    fileFormat: 'CSV'
});
// STEP 13: Results and Interpretation

var ndviStats = ndvi.reduceRegion({
    reducer: ee.Reducer.minMax()
        .combine({
            reducer2: ee.Reducer.mean(),
            sharedInputs: true
        }),
    geometry: rawalLake,
    scale: 10,
    maxPixels: 1e13
});

var ndwiStats = ndwi.reduceRegion({
    reducer: ee.Reducer.minMax()
        .combine({
            reducer2: ee.Reducer.mean(),
            sharedInputs: true
        }),
    geometry: rawalLake,
    scale: 10,
    maxPixels: 1e13
});

print('Final NDVI Statistics:', ndviStats);

print('Final NDWI Statistics:', ndwiStats);