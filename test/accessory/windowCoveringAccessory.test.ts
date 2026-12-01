import util from 'util';
import { afterEach, describe, expect, jest, test } from '@jest/globals';

import WindowCoveringAccessory from '../../src/accessory/WindowCoveringAccessory';
import TuyaDevice, { TuyaDeviceSchemaMode, TuyaDeviceSchemaType } from '../../src/device/TuyaDevice';
import { initLogger } from '../../src/util/Logger';

describe('WindowCoveringAccessory', () => {
  const characteristics = new Map<any, any>();
  const services: any[] = [];
  const logs: string[] = [];
  let device: TuyaDevice;
  let mockDeviceManager: any;
  let mockAccessory: any;
  let mockPlatform: any;

  const makeCharacteristic = (type: any) => {
    const characteristic: any = {
      UUID: type.UUID ?? type,
      value: undefined,
      onGet: jest.fn(function(this: any, handler: any) {
        this.getHandler = handler;
        return this;
      }),
      onSet: jest.fn(function(this: any, handler: any) {
        this.setHandler = handler;
        return this;
      }),
      on: jest.fn(function(this: any, event: string, handler: any) {
        if (event === 'change') {
          this.changeHandler = handler;
        }
        return this;
      }),
      setProps: jest.fn(function(this: any) {
        return this;
      }),
      updateValue: jest.fn(function(this: any, value: any) {
        this.value = value;
        return this;
      }),
    };
    characteristics.set(type, characteristic);
    return characteristic;
  };

  const makeService = (type: any, name?: string, subtype?: string) => {
    const owned: any[] = [];
    const service: any = {
      UUID: subtype || name || type,
      subtype,
      characteristics: owned,
      getCharacteristic: jest.fn((characteristicType: any) => {
        const characteristic = characteristics.get(characteristicType)
          || makeCharacteristic(characteristicType);
        if (!owned.includes(characteristic)) {
          owned.push(characteristic);
        }
        return characteristic;
      }),
      setCharacteristic: jest.fn(function(this: any) {
        return this;
      }),
      updateCharacteristic: jest.fn((characteristicType: any, value: any) => {
        service.getCharacteristic(characteristicType).updateValue(value);
        return service;
      }),
      addListener: jest.fn(),
      testCharacteristic: jest.fn(() => true),
      addOptionalCharacteristic: jest.fn(),
    };
    return service;
  };

  const recordLog = (message?: any, ...args: any[]) => {
    logs.push(util.format(message, ...args));
  };

  afterEach(() => {
    jest.useRealTimers();
  });

  test('does not stop a curtain based on stale or reported position state', async () => {
    jest.useFakeTimers();
    characteristics.clear();
    services.length = 0;
    logs.length = 0;

    const hap = {
      Service: {
        AccessoryInformation: 'AccessoryInformation',
        WindowCovering: 'WindowCovering',
      },
      Characteristic: {
        CurrentPosition: { UUID: 'CurrentPosition' },
        PositionState: { UUID: 'PositionState', INCREASING: 0, DECREASING: 1, STOPPED: 2 },
        TargetPosition: { UUID: 'TargetPosition' },
        OccupancyDetected: { UUID: 'OccupancyDetected' },
        Manufacturer: 'Manufacturer',
        Model: 'Model',
        Name: 'Name',
        ConfiguredName: 'ConfiguredName',
        SerialNumber: 'SerialNumber',
      },
      HapStatusError: Error,
      HAPStatus: { SERVICE_COMMUNICATION_FAILURE: -70402 },
    };

    device = new TuyaDevice({
      id: 'offline-curtain',
      uuid: 'offline-curtain',
      name: 'Offline Curtain',
      online: false,
      owner_id: 'owner',
      product_id: 'curtain-product',
      product_name: 'Curtain',
      category: 'cl',
      schema: [
        {
          code: 'control',
          mode: TuyaDeviceSchemaMode.READ_WRITE,
          type: TuyaDeviceSchemaType.Enum,
          property: { range: ['open', 'stop', 'close'] },
        },
        {
          code: 'percent_control',
          mode: TuyaDeviceSchemaMode.READ_WRITE,
          type: TuyaDeviceSchemaType.Integer,
          property: { min: 0, max: 100, scale: 0, step: 1, unit: '%' },
        },
      ],
      status: [
        { code: 'control', value: 'close' },
        { code: 'percent_control', value: 100 },
      ],
    } as any);

    mockDeviceManager = {
      getDevice: jest.fn(() => device),
      sendCommands: jest.fn(),
    };
    mockPlatform = {
      api: { hap },
      Service: hap.Service,
      Characteristic: hap.Characteristic,
      options: { debug: false, debugLevel: '' },
      deviceManager: mockDeviceManager,
      getDeviceConfig: jest.fn(() => ({ reversePosition: true })),
      getDeviceSchemaConfig: jest.fn(() => undefined),
      log: {
        info: recordLog,
        warn: recordLog,
        error: recordLog,
        debug: recordLog,
      },
    };
    initLogger(mockPlatform.log);

    mockAccessory = {
      context: { deviceID: device.id },
      services,
      getService: jest.fn((type: any) => services.find(service => service.UUID === type)),
      addService: jest.fn((type: any, name?: string, subtype?: string) => {
        const service = makeService(type, name, subtype);
        services.push(service);
        return service;
      }),
    };

    const accessory = new WindowCoveringAccessory(mockPlatform as any, mockAccessory as any);
    accessory.configureServices();

    await jest.advanceTimersByTimeAsync(6000);

    expect(jest.getTimerCount()).toBe(0);
    expect(mockDeviceManager.sendCommands).not.toHaveBeenCalled();
    expect(logs.join('\n')).not.toContain('Device is offline, skip send command.');

    device.online = true;
    device.status.find(status => status.code === 'control')!.value = 'open';
    device.status.find(status => status.code === 'percent_control')!.value = 99;
    const currentPosition = characteristics.get(hap.Characteristic.CurrentPosition);
    expect(currentPosition.changeHandler).toBeDefined();
    currentPosition.changeHandler({ oldValue: 99, newValue: 100 });

    await jest.advanceTimersByTimeAsync(100);

    expect(mockDeviceManager.sendCommands).not.toHaveBeenCalled();

    await characteristics.get(hap.Characteristic.TargetPosition).setHandler(0);
    await jest.advanceTimersByTimeAsync(100);

    expect(mockDeviceManager.sendCommands).toHaveBeenCalledTimes(1);
    expect(mockDeviceManager.sendCommands).toHaveBeenCalledWith('offline-curtain', [
      { code: 'percent_control', value: 100 },
    ]);
  });
});
