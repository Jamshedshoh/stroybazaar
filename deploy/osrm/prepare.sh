#!/bin/sh
# Makes the road data for arrival times: the map of Tajikistan from OpenStreetMap, prepared for OSRM.
# Takes a minute or two, about 900 MB of memory while it runs, and 300 MB of disk. Run it again every few months for new roads, then
# restart osrm. Until it has finished, the data in use stays as it is.
#   sh prepare.sh [folder]      (default: osrm/data beside this file; DOCKER=podman to use Podman)
set -eu
DOCKER=${DOCKER:-docker}
IMAGE=${OSRM_IMAGE:-ghcr.io/project-osrm/osrm-backend:v26.11.0-debian}
MAP=https://download.geofabrik.de/asia/tajikistan-latest.osm.pbf
DATA=${1:-$(cd "$(dirname "$0")" && pwd)/data}
NEW=$DATA.new

rm -rf "$NEW"
mkdir -p "$NEW"
curl -fsSL --retry 3 -o "$NEW/tajikistan.osm.pbf" "$MAP"
osrm() { $DOCKER run --rm -v "$NEW:/data" "$IMAGE" "$@"; }
osrm osrm-extract -p /opt/car.lua /data/tajikistan.osm.pbf
osrm osrm-partition /data/tajikistan.osrm
osrm osrm-customize /data/tajikistan.osrm
rm "$NEW/tajikistan.osm.pbf"

rm -rf "$DATA.old"
[ ! -d "$DATA" ] || mv "$DATA" "$DATA.old"
mv "$NEW" "$DATA"
rm -rf "$DATA.old"
echo "Ready: $DATA"
