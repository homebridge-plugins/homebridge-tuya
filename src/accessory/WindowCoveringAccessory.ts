import { ServiceCharacteristicChange, ServiceEventTypes } from 'homebridge';
import BaseAccessory from './BaseAccessory';
import { configureCurrentPosition } from './characteristic/CurrentPosition';
import { configurePositionState, configurePositionStateByPosition, ControlRange } from './characteristic/PositionState';
import { configureTargetPosition } from './characteristic/TargetPosition';
import { TuyaDeviceSchema } from '../device/TuyaDevice';
import { configureObstructionDetected } from './characteristic/ObstructionDetected';

const SCHEMA_CODE = [
  {
    NAME : 'control',
    TARGET_POSITION_CONTROL: ['work_state', 'control', 'mach_operate'],
    TARGET_POSITION_PERCENT: ['percent_control', 'position'],
    CONTROL_BACK: ['control_back_mode', 'control_back', 'opposite'],
    CURRENT_POSITION_PERCENT: ['percent_state'],
    OBSTRUCTION_DETECTED: ['fault'],
  },
  {
    NAME : 'control_2',
    TARGET_POSITION_CONTROL: ['work_state2', 'control_2', 'mach_operate'],
    TARGET_POSITION_PERCENT: ['percent_control_2', 'position'],
    CONTROL_BACK: ['control_back_mode', 'control_back'],
    CURRENT_POSITION_PERCENT: ['percent_state'],
    OBSTRUCTION_DETECTED: ['fault'],
  },
];

export enum TriState {
  FALSE,
  TRUE,
  INDETERMINATE
}

export default class WindowCoveringAccessory extends BaseAccessory {
  // Some products treat the closed state as position 100%.
  // true: 100% -> close, 0% -> open, false: 0% -> close, 100% -> open
  private isOpposite = TriState.INDETERMINATE;

  requiredSchema() {
    // HAP mandates the presence of Current Position, Position State, and Target Position.
    // Because altering this logic may cause some devices to malfunction, the implementation will remain as it is.
    // return [SCHEMA_CODE[0].TARGET_POSITION_CONTROL];//, SCHEMA_CODE[1].TARGET_POSITION_CONTROL];
    return [];
  }

  configureServices() {
    let amount = 1;
    const schema = this.getSchema('control_2');
    if (schema) {
      amount = 2;
    }
    this.log.info('Curtain amount:', amount);

    // Plugin Settings
    if (this.platform.getDeviceConfig(this.device)?.reversePosition === true) {
      this.isOpposite = TriState.TRUE;
    } else {
      this.isOpposite = TriState.FALSE;
    }

    // FIXME: Automatic detection. Since there were cases where it didn’t work correctly, this was changed to use the plugin settings.
    // this.isOpposite = this.isOppositePositionDevice(
    //   this.getSchema(...SCHEMA_CODE[0].TARGET_POSITION_CONTROL),
    //   this.getSchema(...SCHEMA_CODE[0].CURRENT_POSITION_PERCENT, ...SCHEMA_CODE[0].TARGET_POSITION_PERCENT),
    // );

    if (this.isOpposite === TriState.TRUE) {
      this.log.info('this device treat the closed state as position 100%.');
    }

    for (let i = 0; i < amount; i++) {
      const service = this.accessory.getService(SCHEMA_CODE[i].NAME) ||
        this.accessory.addService(this.Service.WindowCovering, SCHEMA_CODE[i].NAME, SCHEMA_CODE[i].NAME);
      service.addListener(ServiceEventTypes.CHARACTERISTIC_CHANGE, this.positionUpdateListener.bind(
        this,
        this.getSchema(...SCHEMA_CODE[0].TARGET_POSITION_CONTROL)!,
        this.getSchema(...SCHEMA_CODE[0].CURRENT_POSITION_PERCENT, ...SCHEMA_CODE[0].TARGET_POSITION_PERCENT)!,
      ));
      configureCurrentPosition(
        this,
        service,
        this.getSchema(...SCHEMA_CODE[i].CURRENT_POSITION_PERCENT, ...SCHEMA_CODE[i].TARGET_POSITION_PERCENT),
        this.getSchema(...SCHEMA_CODE[i].TARGET_POSITION_CONTROL),
      );

      if (this.getSchema(...SCHEMA_CODE[i].TARGET_POSITION_CONTROL)) {
        configurePositionState(
          this,
          service,
          this.getSchema(...SCHEMA_CODE[i].TARGET_POSITION_CONTROL),
        );
      } else {
        this.log.warn('configurePositionStateByPosition');
        configurePositionStateByPosition(
          this,
          service,
          this.getSchema(...SCHEMA_CODE[i].CURRENT_POSITION_PERCENT),
          this.getSchema(...SCHEMA_CODE[i].TARGET_POSITION_PERCENT),
        );
      }

      configureTargetPosition(
        this,
        service,
        this.getSchema(...SCHEMA_CODE[i].TARGET_POSITION_PERCENT, ...SCHEMA_CODE[i].TARGET_POSITION_CONTROL),
      );

      configureObstructionDetected(
        this,
        service,
        this.getSchema(...SCHEMA_CODE[i].OBSTRUCTION_DETECTED),
      );
    }
  }

  positionUpdateListener(
    positionStateSchema: TuyaDeviceSchema,
    currentPositionSchema: TuyaDeviceSchema,
    change: ServiceCharacteristicChange,
  ) {
    switch (change.characteristic.UUID) {
      case this.Characteristic.TargetPosition.UUID: {
        this.log.debug(`characteristic change:${change.characteristic.displayName}`);
        this.log.debug(`oldValue: ${change.oldValue}, newValue:${change.newValue}`);
        if (this.isOpposite === TriState.INDETERMINATE) {
          this.isOpposite = this.isOppositePositionDevice(positionStateSchema, currentPositionSchema);
        }
        break;
      }
      default:
        break;
    }
  }

  isOppositePositionDevice(positionStateSchema?: TuyaDeviceSchema, currentPositionSchema?: TuyaDeviceSchema) {
    if (!positionStateSchema || !currentPositionSchema) {
      // eslint-disable-next-line max-len
      this.log.debug(`isOppositePositionDevice: ${!positionStateSchema ? 'no state schema ' : ''}${!currentPositionSchema ? 'no position schema' : ''}`);
      return TriState.INDETERMINATE;
    }
    const positionState = this.getStatus(positionStateSchema.code);
    const currentPosition = this.getStatus(currentPositionSchema.code);
    if (!positionState || !currentPosition) {
      // eslint-disable-next-line max-len
      this.log.debug(`isOppositePositionDevice: ${!positionState ? 'getState failed. ' : ''}${!currentPosition ? 'getPosition failed.' : ''}`);
      return TriState.INDETERMINATE;
    }
    const state = positionState.value;
    const position = currentPosition.value as number;
    if (position === 100) {
      if (ControlRange.Close.includes(state as (typeof ControlRange.Close)[number])) {
        return TriState.TRUE;
      } else {
        return TriState.FALSE;
      }
    } else if (position === 0) {
      if (ControlRange.Open.includes(state as (typeof ControlRange.Open)[number])) {
        return TriState.TRUE;
      } else {
        return TriState.FALSE;
      }
    }
    this.log.debug('isOppositePositionDevice: Indeterminate');
    return TriState.INDETERMINATE;
  }
}
