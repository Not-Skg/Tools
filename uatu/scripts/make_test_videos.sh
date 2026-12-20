#!/bin/bash
# Régénère les vidéos factices de la page de test Uatu (ffmpeg + exiftool). Usage : make_test_videos.sh <dossier>
set -e
cd "$1"
ffmpeg -loglevel error -y -f lavfi -i "testsrc2=size=640x360:rate=25:duration=12" -f lavfi -i "sine=frequency=440:duration=12" \
 -c:v libx264 -pix_fmt yuv420p -g 25 -c:a aac -shortest -movflags +faststart \
 -metadata creation_time="2024-07-14T10:32:05Z" -metadata title="Survol Tour Eiffel (factice)" -metadata artist="Jean Testeur" -metadata comment="Vidéo factice Uatu" drone-paris.mp4
exiftool -q -overwrite_original "-UserData:GPSCoordinates=48.858400, 2.294500, 35" -UserData:Make="DJI" -UserData:Model="Mini 4 Pro (factice)" drone-paris.mp4
ffmpeg -loglevel error -y -f lavfi -i "testsrc=size=480x270:rate=30:duration=8" -f lavfi -i "sine=frequency=660:duration=8" \
 -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest -movflags +faststart+use_metadata_tags \
 -metadata creation_time="2025-03-02T15:45:12Z" -metadata com.apple.quicktime.make="Apple" -metadata com.apple.quicktime.model="iPhone 15 Pro" \
 -metadata com.apple.quicktime.software="17.5.1" -metadata com.apple.quicktime.creationdate="2025-03-02T16:45:12+0100" \
 -metadata com.apple.quicktime.location.ISO6709="+45.7640+004.8357+170.000/" -metadata com.apple.quicktime.location.accuracy.horizontal="4.7" \
 -metadata com.apple.quicktime.author="Marie Factice" iphone-lyon.mov
ffmpeg -loglevel error -y -f lavfi -i "smptebars=size=320x240:rate=25:duration=5" -c:v libvpx-vp9 -b:v 200k webcam.webm
ffmpeg -loglevel error -y -f lavfi -i "mandelbrot=size=320x240:rate=25" -t 6 -c:v libx264 -pix_fmt yuv420p -movflags +faststart -metadata creation_time="2023-11-02T08:15:00Z" cachee-marseille.mp4
exiftool -q -overwrite_original "-UserData:GPSCoordinates=43.296500, 5.369800" cachee-marseille.mp4
ffmpeg -loglevel error -y -f lavfi -i "color=c=gray:size=320x240:rate=25:duration=4" -c:v libx264 -pix_fmt yuv420p -map_metadata -1 -fflags +bitexact -flags:v +bitexact nettoyee.mp4
ffmpeg -loglevel error -y -ss 3 -i drone-paris.mp4 -frames:v 1 poster-drone.jpg
