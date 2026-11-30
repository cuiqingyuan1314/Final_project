// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

contract TestReceiver {
    address public target;
    bytes public callback;
    bool public rejectPayment;
    bool public attempted;
    bool public callbackSucceeded;

    function configure(address target_, bytes calldata callback_, bool reject_) external {
        target = target_;
        callback = callback_;
        rejectPayment = reject_;
        attempted = false;
        callbackSucceeded = false;
    }

    function execute(address to, bytes calldata data) external payable returns (bytes memory) {
        (bool ok, bytes memory result) = to.call{value: msg.value}(data);
        if (!ok) assembly { revert(add(result, 32), mload(result)) }
        return result;
    }

    receive() external payable {
        require(!rejectPayment, "Rejected");
        if (callback.length > 0 && !attempted) {
            attempted = true;
            (callbackSucceeded,) = target.call(callback);
        }
    }
}

contract ForceEther {
    constructor(address payable recipient) payable { selfdestruct(recipient); }
}
