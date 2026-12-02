import angular from 'angular';
import Cropper from 'cropperjs';

import './cropper-override.css';

import {cropUtil} from '../../util/crop';

export var cropBox = angular.module('ui.cropBox', [cropUtil.name]);

const cropperTemplate = `
    <cropper-canvas background>
        <cropper-image></cropper-image>
        <cropper-shade hidden></cropper-shade>
        <cropper-handle action="select" plain></cropper-handle>
        <cropper-selection initial-coverage="1" movable resizable>
            <cropper-grid role="grid" bordered covered></cropper-grid>
            <cropper-crosshair centered></cropper-crosshair>
            <cropper-handle action="move" theme-color="rgba(255, 255, 255, 0.35)"></cropper-handle>
            <cropper-handle action="n-resize"></cropper-handle>
            <cropper-handle action="e-resize"></cropper-handle>
            <cropper-handle action="s-resize"></cropper-handle>
            <cropper-handle action="w-resize"></cropper-handle>
            <cropper-handle action="ne-resize"></cropper-handle>
            <cropper-handle action="nw-resize"></cropper-handle>
            <cropper-handle action="se-resize"></cropper-handle>
            <cropper-handle action="sw-resize"></cropper-handle>
        </cropper-selection>
    </cropper-canvas>`;

cropBox.directive('uiCropBox', [
  '$timeout',
  '$parse',
  'safeApply',
  'nextTick',
  'delay',
  'cropSettings',
  function($timeout, $parse, safeApply, nextTick, delay, cropSettings) {

    return {
        restrict: 'A',
        scope: {
            coords:         '=uiCropBox',
            cropType:       '=uiCropBoxCropType',
            originalWidth:  '=uiCropBoxOriginalWidth',
            originalHeight: '=uiCropBoxOriginalHeight',
            onReady:        '&uiCropBoxOnReady'
        },
        link: function (scope, element) {
            var cropper;
            var cropperImage;
            var cropperCanvas;
            var cropperSelection;

            if (typeof scope.coords !== 'object') {
                throw new Error('The uiCropBox directive requires an object as parameter');
            }

            // Note: in Chrome there's a bug whereby the image
            // dimensions aren't properly set when install() is called
            // immediately, apparently if the image is already in the
            // browser cache (?).
            // TODO: check if already loaded, in which case call install immediately
            // FIXME: the delay here is because the image is first draw with it's full width
            // and then redrawn to 100%. On occasion this redraw doesn't happen beofre we install
            // thus stretching the image.
            element.on('load', () => delay(100).then(install));

            var previewImg;
            var widthRatio;
            var heightRatio;

            function install() {

                const image = element[0];
                cropper = new Cropper(image, {template: cropperTemplate});
                cropperImage = cropper.getCropperImage();
                cropperCanvas = cropper.getCropperCanvas();
                cropperSelection = cropper.getCropperSelection();

                cropperSelection.addEventListener('change', update);
                postInit();

                cropperImage.$ready().then(onReady);
            }

            function destroy() {
                if (cropper) {
                    cropperSelection.removeEventListener('change', update);
                    cropper.destroy();
                    cropper = null;
                }
            }

            function onReady() {
                if (!cropper) {
                    return;
                }

                previewImg = cropperImage.$image;
                widthRatio = scope.originalWidth / previewImg.naturalWidth;
                heightRatio = scope.originalHeight / previewImg.naturalHeight;

                const imageRect = cropperImage.getBoundingClientRect();
                const canvasRect = cropperCanvas.getBoundingClientRect();
                cropperSelection.minInset = [
                    imageRect.top - canvasRect.top,
                    canvasRect.right - imageRect.right,
                    canvasRect.bottom - imageRect.bottom,
                    imageRect.left - canvasRect.left
                ].map(inset => `${inset}px`).join(' ');

                update({detail: cropperSelection});

                // Cropper.js fires this outside of Angular's digest cycle,
                // so use safeApply to make sure any bound loading state
                // updates in the view.
                safeApply(scope, () => scope.onReady());
            }

            function update(c) {
                if (!widthRatio || !heightRatio) {
                    return;
                }

                const imageRect = cropperImage.getBoundingClientRect();
                const canvasRect = cropperCanvas.getBoundingClientRect();
                const scaleX = imageRect.width / previewImg.naturalWidth;
                const scaleY = imageRect.height / previewImg.naturalHeight;
                const imageOffsetX = imageRect.left - canvasRect.left;
                const imageOffsetY = imageRect.top - canvasRect.top;

                // Can be triggered from within a $digest cycle
                // (e.g. redraw after aspect changed) or not (user
                // interaction)
                $timeout(() => {
                    scope.coords.x1 = ((c.detail.x - imageOffsetX) / scaleX * widthRatio);
                    scope.coords.y1 = ((c.detail.y - imageOffsetY) / scaleY * heightRatio);
                    scope.coords.x2 = ((c.detail.width + c.detail.x - imageOffsetX) / scaleX * widthRatio);
                    scope.coords.y2 = ((c.detail.height + c.detail.y - imageOffsetY) / scaleY * heightRatio);
                },0);
            }

            // Once initialised, sync all options to cropperjs
            function postInit() {
                scope.$watch('cropType', function(cropType) {
                    const allCropOptions = cropSettings.getCropOptions();
                    const cropSpec = allCropOptions.find(_ => _.key === cropType);
                    cropperSelection.aspectRatio = cropSpec.ratio;
                });

                scope.$on('user-width-change', function(event, width){
                    const newWidth = parseInt(width) / widthRatio;
                    changeSelection({width: newWidth});
                });
                scope.$on('user-height-change', function(event, height){
                    const newHeight = parseInt(height) / heightRatio;
                    changeSelection({height: newHeight});
                });
                scope.$on('user-x-change', function(event, inX){
                    const newX = parseInt(inX) / widthRatio;
                    changeSelection({x: newX});
                });
                scope.$on('user-y-change', function(event, inY){
                    const newY = parseInt(inY) / heightRatio;
                    changeSelection({y: newY});
                });

                scope.$on('$destroy', destroy);
            }

            function changeSelection(changes) {
                if (!widthRatio || !heightRatio) {
                    return;
                }

                const imageRect = cropperImage.getBoundingClientRect();
                const canvasRect = cropperCanvas.getBoundingClientRect();
                const scaleX = imageRect.width / previewImg.naturalWidth;
                const scaleY = imageRect.height / previewImg.naturalHeight;
                const imageOffsetX = imageRect.left - canvasRect.left;
                const imageOffsetY = imageRect.top - canvasRect.top;
                const x = changes.x === undefined
                    ? cropperSelection.x
                    : imageOffsetX + changes.x * scaleX;
                const y = changes.y === undefined
                    ? cropperSelection.y
                    : imageOffsetY + changes.y * scaleY;
                const width = changes.width === undefined
                    ? cropperSelection.width
                    : changes.width * scaleX;
                const height = changes.height === undefined
                    ? cropperSelection.height
                    : changes.height * scaleY;

                cropperSelection.$change(x, y, width, height, cropperSelection.aspectRatio);
            }
        }
    };
}]);
