import CameraAccessory from './CameraAccessory';
import { configureOn } from './characteristic/On';

jest.mock('./characteristic/On', () => ({ configureOn: jest.fn() }));

describe('CameraAccessory motion switch schema override', () => {
  function createCamera(hidden?: boolean, cached = true, available = true) {
    const schema = { code: 'motion_switch' };
    const motionSwitch = { UUID: 'switch', subtype: 'motion_switch' };
    const unrelatedSwitch = { UUID: 'switch', subtype: 'other_switch' };
    const motion = { UUID: 'motion', setCharacteristic: jest.fn() };
    const services = [motion, unrelatedSwitch, ...(cached ? [motionSwitch] : [])];
    const accessory = {
      services,
      getService: jest.fn(() => cached ? motionSwitch : undefined),
      addService: jest.fn(() => motionSwitch),
      removeService: jest.fn(service => {
        services.splice(services.indexOf(service), 1);
      }),
    };
    const camera = Object.assign(Object.create(CameraAccessory.prototype), {
      platform: {
        getDeviceSchemaConfig: jest.fn(() => hidden === undefined ? undefined : { code: schema.code, hidden }),
      },
      device: {},
      accessory,
      Service: { Switch: { UUID: 'switch' } },
      Characteristic: { MotionDetected: 'motion-detected' },
      getSchema: jest.fn(() => available && !hidden ? schema : undefined),
      getMotionService: jest.fn(() => motion),
    });
    return { camera, accessory, schema, motionSwitch, unrelatedSwitch, motion };
  }

  beforeEach(() => jest.clearAllMocks());

  it.each([true, false])('hides the switch with cached=%s and retains motion', cached => {
    const { camera, accessory, motionSwitch, unrelatedSwitch, motion } = createCamera(true, cached);
    camera.configureMotion();
    expect(accessory.removeService.mock.calls).toEqual(cached ? [[motionSwitch]] : []);
    expect(accessory.services).toEqual([motion, unrelatedSwitch]);
    expect(accessory.addService).not.toHaveBeenCalled();
    expect(configureOn).not.toHaveBeenCalled();
    expect(motion.setCharacteristic).toHaveBeenCalledWith('motion-detected', false);
  });

  it.each([undefined, false])('preserves the switch when hidden=%s', hidden => {
    const { camera, accessory, schema, motionSwitch, motion } = createCamera(hidden);
    camera.configureMotion();
    expect(accessory.removeService).not.toHaveBeenCalled();
    expect(configureOn).toHaveBeenCalledWith(camera, motionSwitch, schema);
    expect(motion.setCharacteristic).toHaveBeenCalledWith('motion-detected', false);
  });

  it('recreates the switch when the override is removed', () => {
    const { camera, accessory, schema, motionSwitch } = createCamera(undefined, false);
    camera.configureMotion();
    expect(accessory.addService).toHaveBeenCalledWith(camera.Service.Switch, schema.code, schema.code);
    expect(configureOn).toHaveBeenCalledWith(camera, motionSwitch, schema);
  });

  it('does not remove a cached switch when the schema is temporarily unavailable', () => {
    const { camera, accessory, motionSwitch } = createCamera(undefined, true, false);
    camera.configureMotion();
    expect(accessory.removeService).not.toHaveBeenCalled();
    expect(accessory.services).toContain(motionSwitch);
  });
});
