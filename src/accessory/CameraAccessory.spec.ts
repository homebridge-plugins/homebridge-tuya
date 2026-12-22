import CameraAccessory from './CameraAccessory';

describe('CameraAccessory disableCameraStreaming', () => {
  function createCamera(disableCameraStreaming?: boolean) {
    const services = [
      { UUID: 'rtp', subtype: '0' },
      { UUID: 'rtp', subtype: '1' },
      { UUID: 'microphone' },
      { UUID: 'speaker' },
      { UUID: 'motion' },
      { UUID: 'switch' },
      { UUID: 'doorbell' },
      { UUID: 'light' },
    ];
    const accessory = {
      services,
      removeService: jest.fn(),
    };
    const device = {};
    const getDeviceConfig = jest.fn(() => disableCameraStreaming === undefined ? undefined : { disableCameraStreaming });
    const camera = Object.assign(Object.create(CameraAccessory.prototype), {
      platform: { getDeviceConfig },
      device,
      accessory,
      Service: {
        CameraRTPStreamManagement: { UUID: 'rtp' },
        Microphone: { UUID: 'microphone' },
        Speaker: { UUID: 'speaker' },
      },
      configureCamera: jest.fn(),
      configureMotion: jest.fn(),
      configureDoorbell: jest.fn(),
      configureFloodLight: jest.fn(),
    });

    return { camera, accessory, services, device, getDeviceConfig };
  }

  it.each([undefined, false])('preserves streaming when the option is %s', (value) => {
    const { camera, accessory } = createCamera(value);

    camera.configureServices();

    expect(camera.configureCamera).toHaveBeenCalledTimes(1);
    expect(camera.configureMotion).toHaveBeenCalledTimes(1);
    expect(accessory.removeService).not.toHaveBeenCalled();
  });

  it('omits streaming and removes only cached camera services', () => {
    const { camera, accessory, services, device, getDeviceConfig } = createCamera(true);

    camera.configureServices();

    expect(getDeviceConfig).toHaveBeenCalledWith(device);
    expect(camera.configureCamera).not.toHaveBeenCalled();
    expect(camera.configureMotion).toHaveBeenCalledTimes(1);
    expect(camera.configureDoorbell).toHaveBeenCalledTimes(1);
    expect(camera.configureFloodLight).toHaveBeenCalledTimes(1);
    expect(accessory.removeService.mock.calls).toEqual(services.slice(0, 4).map(service => [service]));
  });
});
